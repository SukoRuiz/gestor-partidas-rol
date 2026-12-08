/* Backend en memoria, SOLO para desarrollo y pruebas (VITE_BACKEND=memory).
 *
 * No guarda nada fuera del navegador: al recargar vuelve a los datos de ejemplo. Sirve para probar la
 * interfaz sin tocar los datos reales, y demuestra que la app no depende de Firebase.
 * Entra solo con un usuario de ejemplo cuyo rol se elige con VITE_DEMO_ROLE (admin por defecto).
 */
import type { Role, WithId } from '@/domain/types';
import { COLLECTIONS, type AuthService, type AuthUser, type Backend, type BatchOp, type Collections, type CollectionName, type Filter, type Repo } from '../../types';
import { demoData } from './demo';

type Doc = Record<string, unknown>;

export function createMemoryBackend(): Backend {
  const role = (import.meta.env.VITE_DEMO_ROLE ?? 'admin') as Role;
  const me: AuthUser = { email: `${role}@demo.local`, name: `Demo (${role})` };
  const data = new Map<CollectionName, Map<string, Doc>>();
  const listeners = new Set<() => void>();
  let seq = 0;
  const now = () => new Date().toISOString();
  const clone = <T>(x: T): T => structuredClone(x);
  const table = (c: CollectionName) => {
    let t = data.get(c);
    if (!t) data.set(c, (t = new Map()));
    return t;
  };
  const notify = () => queueMicrotask(() => listeners.forEach(l => l()));
  const pass = (d: Doc, f?: Filter) => {
    if (!f) return true;
    const v = d[f.field];
    return f.op === '==' ? v === f.value : Array.isArray(v) && v.includes(f.value);
  };

  // datos de ejemplo + el usuario de la sesión
  const seed = demoData();
  for (const [c, docs] of Object.entries(seed)) for (const [id, d] of Object.entries(docs)) table(c as CollectionName).set(id, d);
  table('users').set(me.email, { role, active: true, playerId: role === 'player' ? 'demo-p1' : undefined });
  table('config').set('privacy', { adminMasterData: true });

  let signedIn = true;
  const authCbs = new Set<(u: AuthUser | null) => void>();
  const auth: AuthService = {
    onChange(cb) {
      authCbs.add(cb);
      queueMicrotask(() => cb(signedIn ? me : null));
      return () => authCbs.delete(cb);
    },
    async signIn() { signedIn = true; authCbs.forEach(cb => cb(me)); },
    async signOut() { signedIn = false; authCbs.forEach(cb => cb(null)); },
  };

  function write(o: BatchOp) {
    const t = table(o.col);
    const meta = { updatedAt: now(), updatedBy: me.email };
    if (o.op === 'delete') t.delete(o.id);
    else if (o.op === 'set') t.set(o.id, { createdAt: now(), ...clone(o.data as Doc), ...meta });
    else if (o.op === 'increment') {
      const next: Doc = { ...(t.get(o.id) ?? { createdAt: now() }) };
      for (const [k, v] of Object.entries(o.data)) next[k] = (typeof next[k] === 'number' ? (next[k] as number) : 0) + v;
      t.set(o.id, { ...next, ...meta });
    }
    else {
      const cur = t.get(o.id);
      if (!cur) throw new Error(`No existe ${o.col}/${o.id}`);
      const next: Doc = clone(cur);
      // rutas "a.b" cambian solo esa clave del mapa; `undefined` significa "quitar el campo" (como en Firebase)
      for (const [path, v] of Object.entries(o.data)) {
        const keys = path.split('.');
        let target = next;
        for (const k of keys.slice(0, -1)) {
          if (typeof target[k] !== 'object' || target[k] === null || Array.isArray(target[k])) target[k] = {};
          target = target[k] as Doc;
        }
        const last = keys[keys.length - 1]!;
        if (v === undefined) delete target[last];
        else target[last] = clone(v);
      }
      Object.assign(next, meta);
      t.set(o.id, next);
    }
  }

  function repo<K extends CollectionName>(name: K): Repo<Collections[K]> {
    type T = Collections[K];
    const t = table(name);
    const out = (id: string, d: Doc) => ({ ...clone(d), id }) as WithId<T>;
    const all = (f?: Filter) => [...t].filter(([, d]) => pass(d, f)).map(([id, d]) => out(id, d));
    return {
      async list(f) { return all(f); },
      async get(id) { const d = t.get(id); return d ? out(id, d) : null; },
      async create(d, id) {
        const key = id ?? `m${++seq}`;
        write({ op: 'set', col: name, id: key, data: d });
        notify();
        return key;
      },
      async set(id, d) { write({ op: 'set', col: name, id, data: d }); notify(); },
      async update(id, patch) { write({ op: 'update', col: name, id, data: patch }); notify(); },
      async updatePaths(id, paths) { write({ op: 'update', col: name, id, data: paths }); notify(); },
      async remove(id) { write({ op: 'delete', col: name, id }); notify(); },
      watch(cb, _onError, f) {
        const l = () => cb(all(f));
        listeners.add(l);
        queueMicrotask(l);
        return () => listeners.delete(l);
      },
      watchOne(id, cb) {
        const l = () => { const d = t.get(id); cb(d ? out(id, d) : null); };
        listeners.add(l);
        queueMicrotask(l);
        return () => listeners.delete(l);
      },
      newId: () => `m${++seq}`,
    };
  }

  return {
    name: 'Memoria (demo)',
    auth,
    repos: Object.fromEntries(COLLECTIONS.map(c => [c, repo(c)])) as Backend['repos'],
    async batch(ops) { ops.forEach(write); notify(); },
  };
}
