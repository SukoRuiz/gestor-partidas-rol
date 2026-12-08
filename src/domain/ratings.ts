/* Valoración de las partidas (D67): nota del 1 al 10 (anónima) y comentario para el master (con nombre).
 *
 *  - Vota quien ha venido a alguna sesión jugada (`attendedIds`), cuando la partida está terminada.
 *  - La nota de cada jugador solo la lee él (ratings/{partida}__{jugador}); el master ve la suma y el
 *    número de notas (ratingTotals/{partida}). Las reglas comprueban que la suma cuadra con cada voto.
 *  - El comentario (ratingComments/{partida}__{jugador}) lo leen el jugador y el master; vuelve a «sin leer»
 *    cada vez que el jugador lo cambia.
 *  - Votar es opcional: «Votar en otro momento» lo quita de las pendientes, y se puede votar desde la partida. */
import type { Campaign, Rating, RatingComment, RatingTotals, WithId } from './types';

export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Id de la nota y del comentario de un jugador en una partida. */
export const ratingId = (campaignId: string, playerId: string) => `${campaignId}__${playerId}`;

/** ¿Puede valorar la partida? Terminada y con el jugador presente en alguna sesión jugada. */
export const canRate = (c: Pick<Campaign, 'status' | 'attendedIds'>, playerId: string | undefined): boolean =>
  !!playerId && c.status === 'finished' && (c.attendedIds ?? []).includes(playerId);

/** Nota válida: entero de 0 (sin nota) a 10. */
export const validScore = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= 10;

/**
 * Suma y número de notas tras cambiar la nota de un jugador de `before` a `after` (0 = sin nota).
 * Es lo mismo que comprueban las reglas de la base de datos.
 */
export function nextTotals(t: Pick<RatingTotals, 'sum' | 'count'> | null | undefined, before: number, after: number): { sum: number; count: number } {
  const cur = t ?? { sum: 0, count: 0 };
  return { sum: cur.sum - before + after, count: cur.count - (before > 0 ? 1 : 0) + (after > 0 ? 1 : 0) };
}

/** Nota media (null sin votos). */
export const average = (t: Pick<RatingTotals, 'sum' | 'count'> | null | undefined): number | null =>
  t && t.count > 0 ? t.sum / t.count : null;

/**
 * Partidas que el jugador puede valorar y aún no ha valorado ni ha dejado para otro momento (las pendientes
 * del inicio): sin documento de nota, o con él pero sin nota ni «otro momento».
 */
export function pendingRatings<C extends WithId<Campaign>>(campaigns: C[], mine: Pick<Rating, 'campaignId' | 'score' | 'dismissed'>[], playerId: string | undefined): C[] {
  if (!playerId) return [];
  const byCampaign = new Map(mine.map(r => [r.campaignId, r]));
  return campaigns.filter(c => {
    if (!canRate(c, playerId)) return false;
    const r = byCampaign.get(c.id);
    return !r || (r.score === 0 && !r.dismissed);
  });
}

/** Comentarios sin leer por el master (con texto). */
export const unreadComments = <T extends Pick<RatingComment, 'comment' | 'read'>>(list: T[]): T[] =>
  list.filter(c => !c.read && c.comment.trim() !== '');
