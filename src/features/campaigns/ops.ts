/* Operaciones de partidas y sesiones que tocan varios documentos a la vez (en lote). */
import type { Attendance, Campaign, CampaignMember, Session, WithId } from '@/domain/types';
import { attendedIdsOf, memberIdsOf, sessionMemberIds, withCharacterNames } from '@/domain/campaigns';
import { characterLabel } from '@/domain/characters';
import { ratingId } from '@/domain/ratings';
import type { BatchOp, Data } from '@/data';
import { campaigns, characterById, db, sessions, sessionsOf } from '@/app/state';

/**
 * Guarda los jugadores de una partida y pone al día los permisos de sus sesiones. `dropFrom`: jugadores que
 * salen de la partida y se quitan también de la asistencia de sus sesiones (solo convocados que no vinieron, D68).
 */
export async function saveMembers(c: WithId<Campaign>, members: CampaignMember[], dropFrom: string[] = []): Promise<void> {
  const memberIds = memberIdsOf(members);
  const ops: BatchOp[] = [{ op: 'update', col: 'campaigns', id: c.id, data: { members: withNames(members), memberIds } }];
  for (const s of sessionsOf(c.id)) {
    const attendance = Object.fromEntries(Object.entries(s.attendance ?? {}).filter(([pid]) => !dropFrom.includes(pid)));
    const ids = sessionMemberIds({ memberIds }, attendance);
    const dropped = Object.keys(attendance).length !== Object.keys(s.attendance ?? {}).length;
    if (dropped) ops.push({ op: 'update', col: 'sessions', id: s.id, data: { attendance, memberIds: ids } });
    else if (!sameSet(ids, s.memberIds)) ops.push({ op: 'update', col: 'sessions', id: s.id, data: { memberIds: ids } });
  }
  await db().batch(ops);
}

/** Asistencia limpia (sin claves vacías: la base de datos no admite `undefined`). */
const cleanAttendance = (att: Record<string, Attendance>): Record<string, Attendance> =>
  Object.fromEntries(Object.entries(att).map(([pid, a]) => [pid, a.characterId ? { present: a.present, characterId: a.characterId } : { present: a.present }]));

/** Lote para poner al día quién ha venido a la partida (`attendedIds`, D68) si cambia con estas sesiones. */
function attendedOp(c: WithId<Campaign>, list: Pick<Session, 'status' | 'attendance'>[]): BatchOp[] {
  const ids = attendedIdsOf(list);
  return sameList(ids, c.attendedIds ?? []) ? [] : [{ op: 'update', col: 'campaigns', id: c.id, data: { attendedIds: ids } }];
}

/** Crea una sesión (con sus permisos) y pone al día quién ha venido a la partida. Devuelve su id. */
export async function createSession(c: WithId<Campaign>, data: Data<Session>): Promise<string> {
  const id = db().repos.sessions.newId();
  const attendance = cleanAttendance(data.attendance);
  const clean: Data<Session> = { ...data, summary: data.summary ?? '', campaignId: c.id, attendance, memberIds: sessionMemberIds(c, attendance) };
  await db().batch([
    { op: 'set', col: 'sessions', id, data: clean },
    ...attendedOp(c, [...sessionsOf(c.id), clean]),
  ]);
  return id;
}

/**
 * Cambia campos de una sesión (se guarda sola, D69). Si cambia la asistencia, recalcula sus permisos; si
 * cambia la asistencia o el estado, pone al día quién ha venido a la partida.
 */
export async function patchSession(c: WithId<Campaign>, s: WithId<Session>, patch: Partial<Data<Session>>): Promise<void> {
  const data: Partial<Data<Session>> = { ...patch };
  if (patch.attendance) {
    data.attendance = cleanAttendance(patch.attendance);
    data.memberIds = sessionMemberIds(c, data.attendance);
  }
  const next = { ...s, ...data };
  await db().batch([
    { op: 'update', col: 'sessions', id: s.id, data },
    ...(patch.attendance || patch.status ? attendedOp(c, sessionsOf(c.id).map(x => (x.id === s.id ? next : x))) : []),
  ]);
}

/** Borra una sesión (con sus notas y fotos) y pone al día quién ha venido a la partida. */
export async function deleteSession(c: WithId<Campaign>, s: WithId<Session>): Promise<void> {
  await db().batch([...sessionDeleteOps(s), ...attendedOp(c, sessionsOf(c.id).filter(x => x.id !== s.id))]);
}

/** Borra una partida con todas sus sesiones y sus valoraciones. */
export async function deleteCampaign(c: WithId<Campaign>): Promise<void> {
  const voters = [...new Set([...(c.attendedIds ?? []), ...c.memberIds])];
  await db().batch([
    ...sessionsOf(c.id).flatMap(sessionDeleteOps),
    ...voters.flatMap(pid => [
      { op: 'delete' as const, col: 'ratings' as const, id: ratingId(c.id, pid) },
      { op: 'delete' as const, col: 'ratingComments' as const, id: ratingId(c.id, pid) },
    ]),
    { op: 'delete', col: 'ratingTotals', id: c.id },
    { op: 'delete', col: 'campaigns', id: c.id },
  ]);
}

/** Lotes para borrar una sesión con sus notas de master y sus fotos. */
export function sessionDeleteOps(s: Pick<WithId<Session>, 'id' | 'photos'>): BatchOp[] {
  return [
    { op: 'delete', col: 'sessions', id: s.id },
    { op: 'delete', col: 'sessionNotes', id: s.id },
    ...(s.photos ?? []).map(id => ({ op: 'delete' as const, col: 'sessionImages' as const, id })),
  ];
}

/** Lotes para quitar una ficha de las partidas en las que es el personaje de alguien (al borrarla o cambiarla de jugador). */
export function detachCharacterOps(characterId: string, keepPlayerId?: string): BatchOp[] {
  const ops: BatchOp[] = [];
  for (const c of campaigns.value) {
    if (!c.members.some(m => m.characterId === characterId && m.playerId !== keepPlayerId)) continue;
    const members = c.members.map(m => (m.characterId === characterId && m.playerId !== keepPlayerId ? { playerId: m.playerId } : m));
    ops.push({ op: 'update', col: 'campaigns', id: c.id, data: { members } });
  }
  return ops;
}

/* ---------- uso (para no borrar lo que está en uso) ---------- */

export const campaignsOfGame = (gameId: string) => campaigns.value.filter(c => c.gameId === gameId);
export const campaignsOfGroup = (groupId: string) => campaigns.value.filter(c => c.groupId === groupId);
export const campaignsOfAdventure = (adventureId: string) => campaigns.value.filter(c => c.adventureId === adventureId);
/** Partidas en las que juega o dirige un jugador. */
export const campaignsOfPlayer = (playerId: string) =>
  campaigns.value.filter(c => c.masterId === playerId || c.members.some(m => m.playerId === playerId));
export const sessionsWithPlayer = (playerId: string) => sessions.value.filter(s => playerId in (s.attendance ?? {}));
export const campaignsWithCharacter = (characterId: string) =>
  campaigns.value.filter(c => c.members.some(m => m.characterId === characterId));

/** Los jugadores, limpios y con la copia del nombre de su personaje. */
export const withNames = (members: CampaignMember[]) => withCharacterNames(members, id => { const ch = characterById(id); return ch ? characterLabel(ch) : null; });
const sameSet = (a: string[], b: string[] = []) => a.length === b.length && a.every(x => b.includes(x));
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
