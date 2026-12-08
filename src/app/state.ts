/* Estado global: sesión, usuario y datos sincronizados en tiempo real.
 *
 * Al entrar con Google se busca users/{correo}. Sin documento (o inactivo) → "sin acceso".
 * Con acceso, se escuchan las colecciones pequeñas que usa toda la app; lo demás se carga en cada pantalla. */
import { batch, computed, signal } from '@preact/signals';
import type {
  Adventure, AppUser, Campaign, Character, Game, Group, Layout, Player, Rating, RatingComment, RatingTotals, Saga, Session, WithId,
} from '@/domain/types';
import { byName } from '@/domain/text';
import { canSeeMasterData } from '@/domain/roles';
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
/** Ajustes › el admin puede ver los datos de master (config/privacy; lo permite un master, D66). */
export const adminMasterData = signal(false);
/** Ve los datos privados de master (notas, enlaces, valoraciones): masters y el admin si se le permite (D58, D66). */
export const hasMasterData = computed(() => canSeeMasterData(me.value, adminMasterData.value));

/* ---------- datos compartidos ---------- */
export const games = signal<WithId<Game>[]>([]);
export const players = signal<WithId<Player>[]>([]);
export const groups = signal<WithId<Group>[]>([]);
export const users = signal<WithId<AppUser>[]>([]);
export const layouts = signal<WithId<Layout>[]>([]);
/** Fichas: todas para admin y master; las suyas para un jugador. */
export const characters = signal<WithId<Character>[]>([]);
export const sagas = signal<WithId<Saga>[]>([]);
export const adventures = signal<WithId<Adventure>[]>([]);
/** Partidas y sesiones: todas para admin y master; las suyas para un jugador. */
export const campaigns = signal<WithId<Campaign>[]>([]);
export const sessions = signal<WithId<Session>[]>([]);
/** Valoraciones (D67). Jugador: sus notas y sus comentarios. Quien ve los datos de master: sumas y comentarios. */
export const myRatings = signal<WithId<Rating>[]>([]);
export const ratingTotals = signal<WithId<RatingTotals>[]>([]);
export const ratingComments = signal<WithId<RatingComment>[]>([]);
/** Colecciones que ya han llegado al menos una vez. */
export const loaded = signal<Record<string, boolean>>({});

export const gameById = (id: string) => games.value.find(g => g.id === id) ?? null;
export const playerById = (id: string) => players.value.find(p => p.id === id) ?? null;
export const groupById = (id: string) => groups.value.find(g => g.id === id) ?? null;
export const playerName = (id: string) => playerById(id)?.name ?? 'Jugador desconocido';
/** Nombre que se muestra del usuario: el de su jugador vinculado; si no tiene, el de su cuenta de Google. */
export const myName = computed(() => {
  const pid = me.value?.playerId;
  return (pid ? playerById(pid)?.name : '') || authUser.value?.name || '';
});
export const layoutById = (id: string) => layouts.value.find(l => l.id === id) ?? null;
export const layoutsOf = (gameId: string) => layouts.value.filter(l => l.gameId === gameId);
export const characterById = (id: string) => characters.value.find(c => c.id === id) ?? null;
export const adventureById = (id: string) => adventures.value.find(a => a.id === id) ?? null;
export const sagaById = (id: string) => sagas.value.find(s => s.id === id) ?? null;
export const campaignById = (id: string) => campaigns.value.find(c => c.id === id) ?? null;
export const sessionsOf = (campaignId: string) => sessions.value.filter(s => s.campaignId === campaignId);

const markLoaded = (k: string) => { if (!loaded.value[k]) loaded.value = { ...loaded.value, [k]: true }; };

let dataSubs: Unsubscribe[] = [];
let ratingSubs: Unsubscribe[] = [];
let meSub: Unsubscribe | null = null;
let syncedRole: string | null = null;
let syncedRatings: string | null = null;

function stopRatings() {
  ratingSubs.forEach(u => u());
  ratingSubs = [];
  syncedRatings = null;
  batch(() => { myRatings.value = []; ratingTotals.value = []; ratingComments.value = []; });
}

function stopData() {
  dataSubs.forEach(u => u());
  dataSubs = [];
  syncedRole = null;
  stopRatings();
  batch(() => {
    games.value = []; players.value = []; groups.value = []; users.value = []; layouts.value = []; characters.value = [];
    sagas.value = []; adventures.value = []; campaigns.value = []; sessions.value = [];
    adminMasterData.value = false; loaded.value = {};
  });
}

/**
 * Valoraciones: el jugador escucha sus notas y comentarios; quien ve los datos de master, las sumas y los
 * comentarios de todos. Se vuelve a suscribir si cambia el acceso a los datos de master.
 */
function startRatings(u: WithId<AppUser>, master: boolean) {
  const key = `${u.role}:${u.playerId ?? ''}:${master}`;
  if (syncedRatings === key) return;
  stopRatings();
  syncedRatings = key;
  const r = db().repos;
  if (u.role === 'player') {
    if (!u.playerId) return;
    const mine = { field: 'playerId', op: '==' as const, value: u.playerId };
    ratingSubs.push(
      r.ratings.watch(l => { myRatings.value = l; markLoaded('ratings'); }, onDataError('tus valoraciones'), mine),
      r.ratingComments.watch(l => { ratingComments.value = l; }, onDataError('tus comentarios'), mine),
    );
  } else if (master) {
    ratingSubs.push(
      r.ratingTotals.watch(l => { ratingTotals.value = l; markLoaded('ratings'); }, onDataError('las valoraciones')),
      r.ratingComments.watch(l => { ratingComments.value = l; }, onDataError('los comentarios')),
    );
  }
}

function onDataError(what: string) {
  return (e: Error) => {
    console.error(what, e);
    toast(`No se han podido cargar ${what}: ${errorText(e)}`, 'error');
  };
}

function startData(u: WithId<AppUser>) {
  // se vuelve a suscribir si cambia el rol o el jugador vinculado (un jugador solo recibe sus fichas)
  const key = `${u.role}:${u.playerId ?? ''}`;
  if (syncedRole === key) return;
  stopData();
  syncedRole = key;
  const r = db().repos;
  dataSubs.push(
    r.games.watch(l => { games.value = l.sort(byName); markLoaded('games'); }, onDataError('los juegos')),
    r.players.watch(l => { players.value = l.sort(byName); markLoaded('players'); }, onDataError('los jugadores')),
    r.groups.watch(l => { groups.value = l.sort(byName); markLoaded('groups'); }, onDataError('los grupos')),
    r.config.watchOne('privacy', d => {
      adminMasterData.value = d?.adminMasterData === true;
      markLoaded('privacy');
      startRatings(u, canSeeMasterData(u, adminMasterData.value));
    }, onDataError('los ajustes')),
  );
  dataSubs.push(r.layouts.watch(l => { layouts.value = l.sort(byName); markLoaded('layouts'); }, onDataError('los layouts')));
  dataSubs.push(r.sagas.watch(l => { sagas.value = l.sort(byName); markLoaded('sagas'); }, onDataError('las campañas')));
  const onChars = (l: WithId<Character>[]) => { characters.value = l.sort(byName); markLoaded('characters'); };
  if (u.role === 'player') {
    if (u.playerId) dataSubs.push(r.characters.watch(onChars, onDataError('tus fichas'), { field: 'playerId', op: '==', value: u.playerId }));
    else markLoaded('characters');
  } else {
    dataSubs.push(r.characters.watch(onChars, onDataError('las fichas')));
  }
  dataSubs.push(r.adventures.watch(l => { adventures.value = l.sort(byName); markLoaded('adventures'); }, onDataError('las aventuras')));
  const onCampaigns = (l: WithId<Campaign>[]) => { campaigns.value = l.sort(byName); markLoaded('campaigns'); };
  const onSessions = (l: WithId<Session>[]) => { sessions.value = l; markLoaded('sessions'); };
  if (u.role === 'player') {
    if (u.playerId) {
      const mine = { field: 'memberIds', op: 'array-contains' as const, value: u.playerId };
      dataSubs.push(
        r.campaigns.watch(onCampaigns, onDataError('tus partidas'), mine),
        r.sessions.watch(onSessions, onDataError('tus sesiones'), mine),
      );
    } else { markLoaded('campaigns'); markLoaded('sessions'); }
  } else {
    dataSubs.push(
      r.campaigns.watch(onCampaigns, onDataError('las partidas')),
      r.sessions.watch(onSessions, onDataError('las sesiones')),
    );
  }
  if (u.role === 'admin' || u.role === 'master') {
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
