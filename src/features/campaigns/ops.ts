/* Operaciones de partidas y sesiones que tocan varios documentos a la vez (en lote). */
import type { Attendance, Campaign, CampaignMember, Session, WithId } from '@/domain/types';
import { memberIdsOf, sessionMemberIds, withCharacterNames } from '@/domain/campaigns';
import { characterLabel } from '@/domain/characters';
import type { BatchOp, Data } from '@/data';
import { campaigns, characterById, db, sessions, sessionsOf } from '@/app/state';

/** Guarda los jugadores de una partida y pone al día los permisos de sus sesiones. */
export async function saveMembers(c: WithId<Campaign>, members: CampaignMember[]): Promise<void> {
  const memberIds = memberIdsOf(members);
  const ops: BatchOp[] = [{ op: 'update', col: 'campaigns', id: c.id, data: { members: withNames(members), memberIds } }];
  for (const s of sessionsOf(c.id)) {
    const ids = sessionMemberIds({ memberIds }, s.attendance);
    if (!sameSet(ids, s.memberIds)) ops.push({ op: 'update', col: 'sessions', id: s.id, data: { memberIds: ids } });
  }
  await db().batch(ops);
}

/** Crea o guarda una sesión (calcula sus permisos a partir de la partida y la asistencia). `newId`: id para una sesión nueva. */
export async function saveSession(c: WithId<Campaign>, id: string | null, data: Data<Session>, newId?: string): Promise<string> {
  const attendance: Record<string, Attendance> = {};
  for (const [pid, a] of Object.entries(data.attendance)) attendance[pid] = a.characterId ? { present: a.present, characterId: a.characterId } : { present: a.present };
  const clean: Data<Session> = { ...data, summary: data.summary ?? '', campaignId: c.id, attendance, memberIds: sessionMemberIds(c, attendance) };
  if (id) { await db().repos.sessions.set(id, clean); return id; }
  return db().repos.sessions.create(clean, newId);
}

/** Borra una partida con todas sus sesiones. */
export async function deleteCampaign(c: WithId<Campaign>): Promise<void> {
  await db().batch([
    ...sessionsOf(c.id).flatMap(sessionDeleteOps),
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
