/* Copias de seguridad: formato, comprobación, limpieza previa y unión de jugadores (docs/07-migracion.md).
 * Lógica pura: la lectura y escritura en la base de datos están en features/settings/backup.ts. */
import type { AppUser, Campaign, CampaignMember, Player, Session, WithId } from './types';
import { normalize } from './text';
import { splitContact } from './privacy';
import { layoutNeedsRounding, roundLayoutPages } from './layouts';
import { attendedIdsOf, memberIdsOf, missingMembers } from './campaigns';
import type { LayoutPage } from './types';

export const BACKUP_APP = 'gestor-partidas-rol';
/**
 * 2: datos privados de master en colecciones aparte y contacto en dos campos (D58).
 * 3: campañas (sagas), sin duración ni origen de las aventuras ni listas, valoraciones (D64–D68).
 */
export const BACKUP_VERSION = 3;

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
    version: BACKUP_VERSION,
    createdAt: typeof json.createdAt === 'string' ? json.createdAt : '',
    source: typeof json.source === 'string' ? json.source : undefined,
    data: upgradeData(json.data as BackupData),
  };
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
/** Separación entre dos textos que se juntan. */
const PARA = '\n\n';

/**
 * Pasa datos del formato antiguo al actual. Sirve para copias antiguas y para la puesta al día de la base de datos:
 * - contacto de texto libre de `playerNotes` → `playerContacts` (correo y teléfono) (D58);
 * - notas de las aventuras → `adventureNotes` (solo masters) (D58);
 * - notas de las sesiones → `sessionNotes` (solo masters); el resumen (que ven los jugadores) empieza vacío (D58);
 * - zonas de los layouts con decimales → px enteros (D63);
 * - aventuras sin duración ni origen, y fuera las listas de opciones (`config/lists`) (D64);
 * - quien figura en una sesión es jugador de su partida, y la partida sabe quién ha venido (`attendedIds`) (D68).
 * No cambia lo que ya está en el formato nuevo.
 */
export function upgradeData(data: BackupData): BackupData {
  const out: BackupData = { ...data };
  const own = (col: string) => (out[col] = { ...(out[col] ?? {}) });

  if (data.config && 'lists' in data.config) {
    const { lists: _gone, ...rest } = data.config;
    out.config = rest;
  }
  if (data.campaigns) {
    const bySession = new Map<string, Session[]>();
    for (const s of Object.values(data.sessions ?? {}) as unknown as Session[]) {
      if (typeof s.campaignId === 'string') bySession.set(s.campaignId, [...(bySession.get(s.campaignId) ?? []), s]);
    }
    for (const [id, d] of Object.entries(data.campaigns)) {
      const c = d as unknown as Campaign;
      if (!Array.isArray(c.members)) continue;
      const ss = bySession.get(id) ?? [];
      const extra = missingMembers(c, ss);
      const members: CampaignMember[] = [...c.members, ...extra];
      const attendedIds = attendedIdsOf(ss);
      const same = !extra.length && JSON.stringify(c.attendedIds ?? []) === JSON.stringify(attendedIds);
      if (same) continue;
      own('campaigns')[id] = { ...d, members, memberIds: memberIdsOf(members), attendedIds };
    }
  }

  if (data.playerNotes) {
    const notes = own('playerNotes');
    for (const [id, d] of Object.entries(data.playerNotes)) {
      if (!('contact' in d)) continue;
      const { contact, ...rest } = d;
      notes[id] = rest;
      const c = splitContact(text(contact));
      if ((c.email || c.phone) && !data.playerContacts?.[id]) own('playerContacts')[id] = c;
    }
    out.playerNotes = notes;
  }
  if (data.adventures) {
    const advs = own('adventures');
    for (const [id, d] of Object.entries(data.adventures)) {
      if (!('notes' in d) && !('duration' in d) && !('origin' in d)) continue;
      const { notes, duration: _d, origin: _o, ...rest } = d;
      advs[id] = rest;
      if (!text(notes).trim()) continue;
      const priv = own('adventureNotes');
      const cur = priv[id];
      priv[id] = cur
        ? { ...cur, notes: [text(cur.notes), text(notes)].filter(Boolean).join(PARA) }
        : { notes: text(notes), links: [] };
    }
  }
  if (data.sessions) {
    const ss = own('sessions');
    for (const [id, d] of Object.entries(data.sessions)) {
      if (!('notes' in d) && 'summary' in d) continue;
      const { notes, ...rest } = d;
      ss[id] = { ...rest, summary: text(rest.summary) };
      if (!text(notes).trim()) continue;
      const priv = own('sessionNotes');
      const cur = priv[id];
      priv[id] = { notes: [text(cur?.notes), text(notes)].filter(Boolean).join(PARA) };
    }
  }
  if (data.layouts) {
    // posiciones y tamaños de las zonas en px enteros (D63)
    for (const [id, d] of Object.entries(data.layouts)) {
      if (!Array.isArray(d.pages) || !layoutNeedsRounding(d as { pages: LayoutPage[] })) continue;
      own('layouts')[id] = { ...d, pages: roundLayoutPages(d.pages as LayoutPage[]) };
    }
  }
  return out;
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

/** Colecciones con el id del jugador como id del documento. */
const PLAYER_COLLECTIONS = ['players', 'playerContacts', 'playerNotes'];

/** Qué borrar al vaciar: todo menos usuarios, listas y los jugadores conservados (con su contacto y notas). */
export function cleanupTargets(current: Record<string, string[]>, keptPlayers: Iterable<string>): { col: string; id: string }[] {
  const kept = new Set(keptPlayers);
  const out: { col: string; id: string }[] = [];
  for (const [col, ids] of Object.entries(current)) {
    if (KEEP_ALWAYS.includes(col)) continue;
    for (const id of ids) {
      if (PLAYER_COLLECTIONS.includes(col) && kept.has(id)) continue;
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

/** Cambia los ids de jugador de toda la copia según `map` (jugadores, contacto, notas, fichas, grupos, partidas, sesiones, usuarios). */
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
  if (data.playerContacts) out.playerContacts = rekey(data.playerContacts);
  const set = (col: string, docs: Record<string, Doc> | undefined) => { if (docs) out[col] = docs; };
  set('characters', each(data.characters, d => ('playerId' in d ? { ...d, playerId: m(d.playerId) } : d)));
  set('users', each(data.users, d => ('playerId' in d ? { ...d, playerId: m(d.playerId) } : d)));
  set('groups', each(data.groups, d => ({ ...d, playerIds: ms(d.playerIds) })));
  set('campaigns', each(data.campaigns, d => ({
    ...d,
    masterId: m(d.masterId),
    memberIds: ms(d.memberIds),
    ...('attendedIds' in d ? { attendedIds: ms(d.attendedIds) } : {}),
    members: Array.isArray(d.members) ? d.members.map(x => (isObj(x) ? { ...x, playerId: m(x.playerId) } : x)) : d.members,
  })));
  // comentarios de las valoraciones: id {partida}__{jugador}
  if (data.ratingComments) {
    out.ratingComments = Object.fromEntries(Object.entries(data.ratingComments).map(([id, d]) => {
      const pid = m(d.playerId) as string;
      return [typeof d.campaignId === 'string' && typeof pid === 'string' ? `${d.campaignId}__${pid}` : id, { ...d, playerId: pid }];
    }));
  }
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

/** Colecciones con imágenes pesadas (se comprimen al importar y se escriben de una en una). */
export const IMAGE_COLLECTIONS = ['layoutImages', 'portraits', 'sessionImages'];
