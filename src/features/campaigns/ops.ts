/* Operaciones de partidas y sesiones que tocan varios documentos a la vez (en lote). */
import type { Attendance, Campaign, CampaignMember, Character, CharacterFate, CharacterStatus, Session, WithId } from '@/domain/types';
import {
  attendedIdsOf, isOngoing, memberIdsOf, plannedWithout, renameKey, retargetSession, sessionMemberIds, withCharacterNames,
} from '@/domain/campaigns';
import { characterLabel } from '@/domain/characters';
import { ratingId } from '@/domain/ratings';
import type { BatchOp, Data } from '@/data';
import { campaigns, characterById, db, hasMasterData, sessions, sessionsOf } from '@/app/state';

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

/**
 * Cambia la ficha de un jugador en la partida (D72). Es una corrección: vale para todas sus sesiones, y sus
 * apuntes, notas de master y cómo acaba pasan a la ficha nueva (las notas, solo si se ven los datos de master).
 */
export async function changeMemberCharacter(c: WithId<Campaign>, playerId: string, characterId: string | undefined): Promise<void> {
  const old = c.members.find(m => m.playerId === playerId)?.characterId;
  const members = c.members.map(m => (m.playerId === playerId ? (characterId ? { playerId, characterId } : { playerId }) : m));
  const ops: BatchOp[] = [{ op: 'update', col: 'campaigns', id: c.id, data: { members: withNames(members), memberIds: memberIdsOf(members) } }];
  for (const s of sessionsOf(c.id)) {
    const patch = retargetSession(s, playerId, characterId);
    if (!patch) continue;
    ops.push({ op: 'update', col: 'sessions', id: s.id, data: patch });
    if (old && hasMasterData.value) {
      const notes = await db().repos.sessionNotes.get(s.id);
      const chars = renameKey(notes?.characters, old, characterId);
      if (chars) ops.push({ op: 'update', col: 'sessionNotes', id: s.id, data: { characters: chars } });
    }
  }
  await db().batch(ops);
}

/** Lotes para sacar a un jugador de las sesiones planificadas de una partida (su ficha muere o se retira, D74). */
function leavePlannedOps(c: WithId<Campaign>, playerId: string, after?: Pick<Session, 'date' | 'actualStart'>): BatchOp[] {
  return plannedWithout(sessionsOf(c.id), playerId, after).map(({ s, attendance }) => (
    { op: 'update' as const, col: 'sessions' as const, id: s.id, data: { attendance, memberIds: sessionMemberIds(c, attendance) } }));
}

/**
 * Cambia el estado de una ficha (desde la ficha o desde «Jugadores y fichas»). Si muere o se retira, su
 * jugador sale de las sesiones planificadas de las partidas en curso en las que juega con ella (D74).
 */
export async function setCharacterStatus(ch: WithId<Character>, status: CharacterStatus): Promise<void> {
  const ops: BatchOp[] = [{ op: 'update', col: 'characters', id: ch.id, data: { status } }];
  if (status !== 'active') {
    for (const c of campaigns.value) {
      const m = c.members.find(x => x.characterId === ch.id);
      if (m && isOngoing(c)) ops.push(...leavePlannedOps(c, m.playerId));
    }
  }
  await db().batch(ops);
}

/**
 * Marca (o quita) que un personaje muere o se retira en una sesión (D74): cambia el estado de su ficha y su
 * jugador sale de las sesiones planificadas posteriores. Al quitarlo, la ficha vuelve a estar activa.
 */
export async function setFate(c: WithId<Campaign>, s: WithId<Session>, characterId: string, fate: CharacterFate | null): Promise<void> {
  const prev = s.characterFate?.[characterId];
  const map = { ...(s.characterFate ?? {}) };
  if (fate) map[characterId] = fate;
  else delete map[characterId];
  const ops: BatchOp[] = [{ op: 'update', col: 'sessions', id: s.id, data: { characterFate: map } }];
  const ch = characterById(characterId);
  if (ch && fate && ch.status !== fate) ops.push({ op: 'update', col: 'characters', id: ch.id, data: { status: fate } });
  if (ch && !fate && prev && ch.status === prev) ops.push({ op: 'update', col: 'characters', id: ch.id, data: { status: 'active' } });
  const pid = Object.entries(s.attendance ?? {}).find(([, a]) => a.characterId === characterId)?.[0]
    ?? c.members.find(m => m.characterId === characterId)?.playerId;
  if (fate && pid) ops.push(...leavePlannedOps(c, pid, s).filter(o => o.id !== s.id));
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
