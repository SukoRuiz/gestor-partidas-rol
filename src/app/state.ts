/* Estado global: sesión, usuario y datos sincronizados en tiempo real.
 *
 * Al entrar con Google se busca users/{correo}. Sin documento (o inactivo) → "sin acceso".
 * Con acceso, se escuchan las colecciones pequeñas que usa toda la app; lo demás se carga en cada pantalla. */
import { batch, computed, signal } from '@preact/signals';
import type { AppUser, Game, Group, ListsConfig, Player, WithId } from '@/domain/types';
import { DEFAULT_LISTS } from '@/domain/lists';
import { byName } from '@/domain/text';
import { loadBackend, type AuthUser, type Backend, type Unsubscribe } from '@/data';
import { errorText, toast } from '@/ui/feedback';

let backend: Backend | null = null;
/** El backend activo (solo después de start()). */
export const db = (): Backend => {
  if (!backend) throw new Error('Backend sin iniciar');
  return backend;
};

export type SessionStatus = 'loading' | 'signedOut' | 'noAccess' | 'ready' | 'error';
export const status = signal<SessionStatus>('loading');
export const startError = signal('');
export const authUser = signal<AuthUser | null>(null);
export const me = signal<WithId<AppUser> | null>(null);

export const role = computed(() => me.value?.role ?? null);
export const isAdmin = computed(() => role.value === 'admin');
export const isStaff = computed(() => role.value === 'admin' || role.value === 'master');

/* ---------- datos compartidos ---------- */
export const games = signal<WithId<Game>[]>([]);
export const players = signal<WithId<Player>[]>([]);
export const groups = signal<WithId<Group>[]>([]);
export const users = signal<WithId<AppUser>[]>([]);
export const lists = signal<ListsConfig>({ ...DEFAULT_LISTS });
/** Colecciones que ya han llegado al menos una vez. */
export const loaded = signal<Record<string, boolean>>({});

export const gameById = (id: string) => games.value.find(g => g.id === id) ?? null;
export const playerById = (id: string) => players.value.find(p => p.id === id) ?? null;
export const groupById = (id: string) => groups.value.find(g => g.id === id) ?? null;
export const playerName = (id: string) => playerById(id)?.name ?? 'Jugador desconocido';

const markLoaded = (k: string) => { if (!loaded.value[k]) loaded.value = { ...loaded.value, [k]: true }; };

let dataSubs: Unsubscribe[] = [];
let meSub: Unsubscribe | null = null;
let syncedRole: string | null = null;

function stopData() {
  dataSubs.forEach(u => u());
  dataSubs = [];
  syncedRole = null;
  batch(() => {
    games.value = []; players.value = []; groups.value = []; users.value = [];
    lists.value = { ...DEFAULT_LISTS }; loaded.value = {};
  });
}

function onDataError(what: string) {
  return (e: Error) => {
    console.error(what, e);
    toast(`No se han podido cargar ${what}: ${errorText(e)}`, 'error');
  };
}

function startData(u: WithId<AppUser>) {
  if (syncedRole === u.role) return;
  stopData();
  syncedRole = u.role;
  const r = db().repos;
  dataSubs.push(
    r.games.watch(l => { games.value = l.sort(byName); markLoaded('games'); }, onDataError('los juegos')),
    r.players.watch(l => { players.value = l.sort(byName); markLoaded('players'); }, onDataError('los jugadores')),
    r.groups.watch(l => { groups.value = l.sort(byName); markLoaded('groups'); }, onDataError('los grupos')),
    r.config.watchOne('lists', d => {
      if (d) lists.value = { ...DEFAULT_LISTS, ...d };
      else if (u.role === 'admin' || u.role === 'master') void r.config.set('lists', { ...DEFAULT_LISTS }).catch(() => {});
      markLoaded('lists');
    }, onDataError('las listas')),
  );
  if (u.role === 'admin') {
    dataSubs.push(r.users.watch(l => {
      users.value = l.sort((a, b) => a.id.localeCompare(b.id));
      markLoaded('users');
    }, onDataError('los usuarios')));
  }
}

/** Arranca la app: carga el backend y sigue la sesión. */
export async function start() {
  try {
    backend = await loadBackend();
  } catch (e) {
    startError.value = errorText(e);
    status.value = 'error';
    return;
  }
  backend.auth.onChange(u => {
    meSub?.();
    meSub = null;
    authUser.value = u;
    if (!u) {
      stopData();
      me.value = null;
      status.value = 'signedOut';
      return;
    }
    status.value = 'loading';
    meSub = db().repos.users.watchOne(u.email, doc => {
      if (!doc || !doc.active) {
        stopData();
        me.value = null;
        status.value = 'noAccess';
        return;
      }
      me.value = doc;
      startData(doc);
      status.value = 'ready';
    }, () => {
      // sin permiso para leer su propio usuario: no está dado de alta
      stopData();
      me.value = null;
      status.value = 'noAccess';
    });
  });
}

export async function signIn() {
  try {
    await db().auth.signIn();
  } catch (e) {
    const msg = errorText(e);
    if (/popup-closed|cancelled-popup/i.test(msg)) return;
    toast(/popup-blocked/i.test(msg)
      ? 'El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes para esta web.'
      : `No se ha podido iniciar sesión: ${msg}`, 'error');
  }
}

export const signOut = () => db().auth.signOut();
