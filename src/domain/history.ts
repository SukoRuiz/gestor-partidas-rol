/* Historia de una partida y de un personaje: sus sesiones jugadas, de la más antigua a la más reciente (D62). */
import type { Campaign, Session, WithId } from './types';
import { bySessionDate, numberSessions } from './campaigns';

export interface HistoryEntry {
  session: WithId<Session>;
  /** Número de la sesión dentro de su partida. */
  number: number;
}

/** Sesiones jugadas de una partida, de la más antigua a la más reciente. */
export function campaignHistory(sessions: WithId<Session>[], campaignId: string): HistoryEntry[] {
  const mine = sessions.filter(s => s.campaignId === campaignId);
  const nums = numberSessions(mine);
  return mine.filter(s => s.status === 'played').sort(bySessionDate).map(s => ({ session: s, number: nums.get(s.id) ?? 0 }));
}

/**
 * Personajes que jugaron una sesión (los presentes con ficha), sin repetir, para listarlos separados por comas.
 * `nameOf` da el nombre de una ficha (o null si no se conoce).
 */
export function sessionCharacters(s: Pick<Session, 'attendance'>, nameOf: (characterId: string) => string | null): string[] {
  const out: string[] = [];
  for (const a of Object.values(s.attendance ?? {})) {
    if (!a.present || !a.characterId) continue;
    const n = nameOf(a.characterId);
    if (n && !out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a.localeCompare(b, 'es'));
}

/** Nombre de un personaje a partir de la copia que guarda la partida (lo que ven los jugadores, D54). */
export function memberCharacterName(c: Pick<Campaign, 'members'> | null | undefined, characterId: string): string | null {
  return c?.members.find(m => m.characterId === characterId)?.characterName?.trim() || null;
}

export interface CharacterHistory {
  campaignId: string;
  entries: HistoryEntry[];
}

/**
 * Historia de un personaje: las sesiones jugadas en las que estuvo (presente con esa ficha), agrupadas por partida.
 * Las partidas, por su primera sesión con él; dentro, de la más antigua a la más reciente.
 */
export function characterHistory(sessions: WithId<Session>[], characterId: string): CharacterHistory[] {
  const nums = numberSessions(sessions);
  const played = sessions
    .filter(s => s.status === 'played' && Object.values(s.attendance ?? {}).some(a => a.present && a.characterId === characterId))
    .sort(bySessionDate);
  const groups = new Map<string, HistoryEntry[]>();
  for (const s of played) {
    const list = groups.get(s.campaignId) ?? [];
    list.push({ session: s, number: nums.get(s.id) ?? 0 });
    groups.set(s.campaignId, list);
  }
  return [...groups].map(([campaignId, entries]) => ({ campaignId, entries }));
}

/** Máximo de fotos por sesión (mientras las imágenes vayan dentro de la base de datos). */
export const MAX_SESSION_PHOTOS = 10;
