/* Copias de seguridad: formato, comprobación, limpieza previa y unión de jugadores (docs/07-migracion.md).
 * Lógica pura: la lectura y escritura en la base de datos están en features/settings/backup.ts. */
import type { AppUser, ListName, ListsConfig, Player, WithId } from './types';
import { normalize } from './text';
import { DEFAULT_LISTS } from './lists';

export const BACKUP_APP = 'gestor-partidas-rol';
export const BACKUP_VERSION = 1;

/** Documento guardado en la copia (sin id: el id es la clave). */
export type Doc = Record<string, unknown>;
/** Colección → id → documento. */
export type BackupData = Record<string, Record<string, Doc>>;

export interface Backup {
  app: string;
  version: number;
  /** Fecha ISO de la copia. */
  createdAt: string;
  /** De dónde sale (p. ej. "migración"). Solo informativo. */
  source?: string;
  data: BackupData;
}

/** Colecciones que la limpieza previa no borra nunca: usuarios y listas de opciones. */
export const KEEP_ALWAYS = ['users', 'config'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Comprueba que el JSON es una copia de esta app y la devuelve. Lanza un error explicado si no. */
export function parseBackup(json: unknown, known: readonly string[]): Backup {
  if (!isObj(json) || json.app !== BACKUP_APP) {
    throw new Error('El archivo no es una copia de seguridad de esta web.');
  }
  if (typeof json.version !== 'number' || json.version > BACKUP_VERSION) {
    throw new Error('La copia es de una versión más nueva de la web. Recarga la página y vuelve a probar.');
  }
  if (!isObj(json.data)) throw new Error('La copia está vacía o dañada.');
  const unknown = Object.keys(json.data).filter(c => !known.includes(c));
  if (unknown.length) throw new Error(`La copia trae colecciones desconocidas: ${unknown.join(', ')}.`);
  for (const [col, docs] of Object.entries(json.data)) {
    if (!isObj(docs) || !Object.values(docs).every(isObj)) throw new Error(`La colección «${col}» de la copia está dañada.`);
  }
  return {
    app: BACKUP_APP,
    version: json.version,
    createdAt: typeof json.createdAt === 'string' ? json.createdAt : '',
    source: typeof json.source === 'string' ? json.source : undefined,
    data: json.data as BackupData,
  };
}

/** Número de documentos por colección. */
export function backupCounts(data: BackupData): Record<string, number> {
  return Object.fromEntries(Object.entries(data).map(([c, docs]) => [c, Object.keys(docs).length]));
}

/** Jugadores que conviene conservar al vaciar: los vinculados a un usuario y los masters. */
export function defaultKeptPlayers(users: AppUser[], players: WithId<Player>[]): string[] {
  const linked = new Set(users.map(u => u.playerId).filter((x): x is string => !!x));
  return players.filter(p => linked.has(p.id) || p.isMaster).map(p => p.id);
}

/** Qué borrar al vaciar: todo menos usuarios, listas y los jugadores conservados (con sus notas). */
export function cleanupTargets(current: Record<string, string[]>, keptPlayers: Iterable<string>): { col: string; id: string }[] {
  const kept = new Set(keptPlayers);
  const out: { col: string; id: string }[] = [];
  for (const [col, ids] of Object.entries(current)) {
    if (KEEP_ALWAYS.includes(col)) continue;
    for (const id of ids) {
      if ((col === 'players' || col === 'playerNotes') && kept.has(id)) continue;
      out.push({ col, id });
    }
  }
  return out;
}

/**
 * Une los jugadores de la copia con los que ya hay (por nombre, sin acentos ni mayúsculas): devuelve
 * id de la copia → id existente. Así no se duplican (p. ej. el master que se conserva al vaciar).
 */
export function matchPlayers(backupPlayers: Record<string, Doc>, existing: { id: string; name: string }[]): Map<string, string> {
  const byName = new Map<string, string>();
  for (const p of existing) {
    const k = normalize(p.name);
    if (k && !byName.has(k)) byName.set(k, p.id);
  }
  const out = new Map<string, string>();
  for (const [id, p] of Object.entries(backupPlayers)) {
    const to = byName.get(normalize(String(p.name ?? '')));
    if (to && to !== id) out.set(id, to);
  }
  return out;
}

/** Cambia los ids de jugador de toda la copia según `map` (jugadores, notas, fichas, grupos, partidas, sesiones, usuarios). */
export function remapPlayers(data: BackupData, map: Map<string, string>): BackupData {
  if (!map.size) return data;
  const m = (id: unknown) => (typeof id === 'string' ? map.get(id) ?? id : id);
  const ms = (ids: unknown) => (Array.isArray(ids) ? [...new Set(ids.map(m))] : ids);
  const rekey = (docs: Record<string, Doc> = {}) => Object.fromEntries(Object.entries(docs).map(([id, d]) => [m(id) as string, d]));
  const each = (docs: Record<string, Doc> | undefined, fn: (d: Doc) => Doc) =>
    docs && Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, fn(d)]));

  const out: BackupData = { ...data };
  if (data.players) out.players = rekey(data.players);
  if (data.playerNotes) out.playerNotes = rekey(data.playerNotes);
  const set = (col: string, docs: Record<string, Doc> | undefined) => { if (docs) out[col] = docs; };
  set('characters', each(data.characters, d => ('playerId' in d ? { ...d, playerId: m(d.playerId) } : d)));
  set('users', each(data.users, d => ('playerId' in d ? { ...d, playerId: m(d.playerId) } : d)));
  set('groups', each(data.groups, d => ({ ...d, playerIds: ms(d.playerIds) })));
  set('campaigns', each(data.campaigns, d => ({
    ...d,
    masterId: m(d.masterId),
    memberIds: ms(d.memberIds),
    members: Array.isArray(d.members) ? d.members.map(x => (isObj(x) ? { ...x, playerId: m(x.playerId) } : x)) : d.members,
  })));
  set('sessions', each(data.sessions, d => ({
    ...d,
    memberIds: ms(d.memberIds),
    attendance: isObj(d.attendance) ? Object.fromEntries(Object.entries(d.attendance).map(([pid, a]) => [m(pid) as string, a])) : d.attendance,
  })));
  return out;
}

/** Copia de seguridad de todo lo que hay (para descargar). */
export function makeBackup(data: BackupData, now = new Date()): Backup {
  return { app: BACKUP_APP, version: BACKUP_VERSION, createdAt: now.toISOString(), data };
}

/** Nombre del archivo de una copia: copia-AAAA-MM-DD.json */
export const backupFileName = (now = new Date()) => `copia-${now.toISOString().slice(0, 10)}.json`;

/** Documento sin el id (en la copia, el id es la clave). Se guarda la fecha de creación. */
export function withoutId(d: Doc): Doc {
  const { id: _i, ...rest } = d;
  return rest;
}

/**
 * Opciones de las listas (duración y origen) que usan las aventuras de la copia y no existen:
 * se añaden al importar, con el nombre de la lista por defecto si lo tiene.
 */
export function missingOptions(lists: Pick<ListsConfig, ListName>, adventures: Record<string, Doc> = {}): Pick<ListsConfig, ListName> | null {
  const fieldOf: Record<ListName, 'duration' | 'origin'> = { adventureDurations: 'duration', adventureOrigins: 'origin' };
  let changed = false;
  const out = { ...lists };
  for (const name of Object.keys(fieldOf) as ListName[]) {
    const used = new Set(Object.values(adventures).map(a => a[fieldOf[name]]).filter((x): x is string => typeof x === 'string' && !!x));
    for (const id of used) {
      if (out[name].some(o => o.id === id)) continue;
      out[name] = [...out[name], DEFAULT_LISTS[name].find(o => o.id === id) ?? { id, label: id }];
      changed = true;
    }
  }
  return changed ? out : null;
}

/** Colecciones con imágenes pesadas (se comprimen al importar y se escriben de una en una). */
export const IMAGE_COLLECTIONS = ['layoutImages', 'portraits'];
