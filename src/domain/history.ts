/* Historia de una partida y de un personaje: sus sesiones jugadas, de la más antigua a la más reciente (D62). */
import type { Campaign, CharacterFate, Session, WithId } from './types';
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

export interface CharacterNote {
  characterId: string;
  name: string;
  text: string;
}

/**
 * Apuntes por personaje de una sesión (D65), con texto, ordenados por nombre. `notes` es el mapa ficha → texto
 * (los apuntes históricos de la sesión o las notas de master por personaje).
 */
export function characterNotesList(notes: Record<string, string> | undefined, nameOf: (characterId: string) => string | null): CharacterNote[] {
  return Object.entries(notes ?? {})
    .filter(([, t]) => t.trim() !== '')
    .map(([characterId, text]) => ({ characterId, name: nameOf(characterId) ?? 'Personaje', text }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export interface CharacterLogEntry extends CharacterNote {
  /** Muere o se retira en esa sesión (D74). */
  fate?: CharacterFate;
}

/**
 * Apuntes históricos de una sesión junto con cómo acaba cada personaje (D74): los personajes con texto o con
 * muerte o retirada, ordenados por nombre.
 */
export function characterLogList(
  s: Pick<Session, 'characterLog' | 'characterFate'>, nameOf: (characterId: string) => string | null, onlyId?: string,
): CharacterLogEntry[] {
  const ids = new Set([
    ...Object.entries(s.characterLog ?? {}).filter(([, t]) => t.trim() !== '').map(([k]) => k),
    ...Object.keys(s.characterFate ?? {}),
  ]);
  return [...ids].filter(id => !onlyId || id === onlyId)
    .map(id => {
      const e: CharacterLogEntry = { characterId: id, name: nameOf(id) ?? 'Personaje', text: s.characterLog?.[id]?.trim() ? s.characterLog[id]! : '' };
      const f = s.characterFate?.[id];
      if (f) e.fate = f;
      return e;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/**
 * Historia de un personaje: las sesiones jugadas en las que estuvo (presente con esa ficha) o que tienen un
 * apunte histórico suyo o su muerte o retirada, agrupadas por partida. Las partidas, por su primera sesión
 * con él; dentro, de la más antigua a la más reciente.
 */
export function characterHistory(sessions: WithId<Session>[], characterId: string): CharacterHistory[] {
  const nums = numberSessions(sessions);
  const played = sessions
    .filter(s => s.status === 'played' && (
      Object.values(s.attendance ?? {}).some(a => a.present && a.characterId === characterId)
      || !!s.characterLog?.[characterId]?.trim() || !!s.characterFate?.[characterId]))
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
