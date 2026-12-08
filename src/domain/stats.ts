/* Estadísticas: filtros (ámbito), agrupaciones, series por mes y por sesión, rankings.
 * Se apoya en campaigns.ts (horas, asistencia, avance). Todo son cálculos puros. */
import type { Adventure, Campaign, Character, CharacterStatus, Session, WithId } from './types';
import { bySessionDate, numberSessions, progress, realMin, summarize, type Summary } from './campaigns';
import { addDays, dayDiff, today } from './time';

/** Qué se mira. Vacío = todo. `year` ("2026") limita las sesiones, no las partidas. */
export interface StatsScope {
  gameId?: string;
  /** Campaña (las partidas de sus aventuras). */
  sagaId?: string;
  adventureId?: string;
  groupId?: string;
  masterId?: string;
  campaignId?: string;
  playerId?: string;
  year?: string;
}

export const SCOPE_KEYS = ['gameId', 'sagaId', 'adventureId', 'groupId', 'masterId', 'campaignId', 'playerId', 'year'] as const;
export const isEmptyScope = (s: StatsScope) => SCOPE_KEYS.every(k => !s[k]);

/** El jugador figura en la sesión: convocado (asistencia) o como master de su partida. */
const withPlayer = (s: Session, pid: string, c: Pick<Campaign, 'masterId'> | undefined) =>
  pid in (s.attendance ?? {}) || c?.masterId === pid;

/**
 * Partidas y sesiones dentro del ámbito.
 *  - Partidas: las que cumplen juego, aventura, grupo, master y partida; con jugador, aquellas en las que
 *    juega, dirige o ha venido a alguna sesión. Con año, solo las que tienen sesiones ese año.
 *  - Sesiones: las de esas partidas (del año, si lo hay; con jugador, aquellas en las que figura).
 */
export function applyScope<C extends WithId<Campaign>, S extends WithId<Session>>(
  scope: StatsScope, campaigns: C[], sessions: S[], adventures: WithId<Pick<Adventure, 'sagaId'>>[] = [],
): { campaigns: C[]; sessions: S[] } {
  const pid = scope.playerId;
  const byId = new Map(campaigns.map(c => [c.id, c]));
  const sagaOf = new Map(adventures.map(a => [a.id, a.sagaId ?? '']));
  let cs = campaigns.filter(c =>
    (!scope.gameId || c.gameId === scope.gameId)
    && (!scope.sagaId || sagaOf.get(c.adventureId) === scope.sagaId)
    && (!scope.adventureId || c.adventureId === scope.adventureId)
    && (!scope.groupId || c.groupId === scope.groupId)
    && (!scope.masterId || c.masterId === scope.masterId)
    && (!scope.campaignId || c.id === scope.campaignId)
    && (!pid || c.memberIds.includes(pid) || c.masterId === pid || sessions.some(s => s.campaignId === c.id && pid in (s.attendance ?? {}))));
  const ids = new Set(cs.map(c => c.id));
  const ss = sessions.filter(s => ids.has(s.campaignId)
    && (!scope.year || (s.date || '').startsWith(scope.year))
    && (!pid || withPlayer(s, pid, byId.get(s.campaignId))));
  if (scope.year) {
    const withSessions = new Set(ss.map(s => s.campaignId));
    cs = cs.filter(c => withSessions.has(c.id));
  }
  return { campaigns: cs, sessions: ss };
}

/** Años con sesiones, del más reciente al más antiguo. */
export const yearsOf = (sessions: Pick<Session, 'date'>[]): string[] =>
  [...new Set(sessions.map(s => (s.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();

export interface MonthPoint { key: string; sessions: number; real: number }

/** Sesiones jugadas y minutos por mes, de la primera a la última (también los meses sin sesiones). */
export function byMonth(sessions: Session[]): MonthPoint[] {
  const played = sessions.filter(s => s.status === 'played' && /^\d{4}-\d{2}/.test(s.date || ''));
  if (!played.length) return [];
  const m = new Map<string, MonthPoint>();
  for (const s of played) {
    const key = s.date.slice(0, 7);
    const e = m.get(key) ?? { key, sessions: 0, real: 0 };
    e.sessions++;
    e.real += realMin(s) ?? 0;
    m.set(key, e);
  }
  const keys = [...m.keys()].sort();
  const out: MonthPoint[] = [];
  let [y, mo] = keys[0]!.split('-').map(Number) as [number, number];
  const last = keys.at(-1)!;
  for (;;) {
    const key = `${y}-${String(mo).padStart(2, '0')}`;
    out.push(m.get(key) ?? { key, sessions: 0, real: 0 });
    if (key >= last) break;
    if (++mo > 12) { mo = 1; y++; }
  }
  return out;
}

export interface SessionPoint { id: string; campaignId: string; date: string; num?: number; title: string; real: number | null; present: number; convoked: number }

/** Las sesiones jugadas en orden, con su número dentro de la partida, horas y asistencia. */
export function sessionSeries(sessions: WithId<Session>[], allSessions: WithId<Session>[] = sessions): SessionPoint[] {
  const nums = numberSessions(allSessions);
  return sessions.filter(s => s.status === 'played').sort(bySessionDate).map(s => {
    const att = Object.values(s.attendance ?? {});
    return {
      id: s.id, campaignId: s.campaignId, date: s.date, num: nums.get(s.id), title: s.title, real: realMin(s),
      present: att.filter(a => a.present).length, convoked: att.length,
    };
  });
}

export interface BreakdownRow { key: string; campaigns: number; active: number; finished: number; sum: Summary }

/** Resumen agrupado (por juego, grupo, master, aventura…): partidas y estadísticas de sus sesiones. */
export function breakdown<C extends WithId<Campaign>>(campaigns: C[], sessions: Session[], keyOf: (c: C) => string, now = today()): BreakdownRow[] {
  const groups = new Map<string, C[]>();
  for (const c of campaigns) {
    const k = keyOf(c);
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return [...groups.entries()].map(([key, cs]) => {
    const ids = new Set(cs.map(c => c.id));
    return {
      key, campaigns: cs.length,
      active: cs.filter(c => c.status === 'active').length,
      finished: cs.filter(c => c.status === 'finished').length,
      sum: summarize(sessions.filter(s => ids.has(s.campaignId)), now),
    };
  }).sort((a, b) => b.sum.real - a.sum.real || b.sum.played - a.sum.played || b.campaigns - a.campaigns);
}

export interface PlayerGameRow { playerId: string; total: number; byGame: Record<string, number> }

/** Minutos jugados por cada jugador en cada juego (solo las sesiones a las que vino). */
export function hoursByPlayerAndGame(sessions: Session[], gameOf: (campaignId: string) => string | undefined): { games: string[]; rows: PlayerGameRow[] } {
  const rows = new Map<string, PlayerGameRow>();
  const gameTotals = new Map<string, number>();
  for (const s of sessions) {
    if (s.status !== 'played') continue;
    const r = realMin(s), g = gameOf(s.campaignId);
    if (r == null || !g) continue;
    for (const [pid, a] of Object.entries(s.attendance ?? {})) {
      if (!a.present) continue;
      const e = rows.get(pid) ?? { playerId: pid, total: 0, byGame: {} };
      e.total += r;
      e.byGame[g] = (e.byGame[g] ?? 0) + r;
      rows.set(pid, e);
      gameTotals.set(g, (gameTotals.get(g) ?? 0) + r);
    }
  }
  const games = [...gameTotals.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  return { games, rows: [...rows.values()].sort((a, b) => b.total - a.total) };
}

export type StatusCount = Record<CharacterStatus, number> & { key: string; total: number };

/** Fichas por estado (activas, muertas, retiradas), agrupadas por la clave que se dé. */
export function charactersByStatus<T extends Pick<Character, 'status'>>(chars: T[], keyOf: (c: T) => string): StatusCount[] {
  const m = new Map<string, StatusCount>();
  for (const c of chars) {
    const key = keyOf(c);
    const e = m.get(key) ?? { key, total: 0, active: 0, dead: 0, retired: 0 };
    e[c.status]++;
    e.total++;
    m.set(key, e);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export interface MasterRow {
  masterId: string;
  campaigns: number;
  active: number;
  finished: number;
  played: number;
  real: number;
  players: number;
  last: string | null;
}

/** Lo que ha dirigido cada master: partidas, sesiones, horas y jugadores distintos. */
export function masterRanking(campaigns: WithId<Campaign>[], sessions: Session[]): MasterRow[] {
  const m = new Map<string, MasterRow & { ids: Set<string>; who: Set<string> }>();
  for (const c of campaigns) {
    if (!c.masterId) continue;
    const e = m.get(c.masterId) ?? { masterId: c.masterId, campaigns: 0, active: 0, finished: 0, played: 0, real: 0, players: 0, last: null, ids: new Set(), who: new Set() };
    e.campaigns++;
    if (c.status === 'active') e.active++;
    if (c.status === 'finished') e.finished++;
    e.ids.add(c.id);
    for (const p of c.memberIds) e.who.add(p);
    m.set(c.masterId, e);
  }
  for (const e of m.values()) {
    for (const s of sessions) {
      if (!e.ids.has(s.campaignId) || s.status !== 'played') continue;
      e.played++;
      e.real += realMin(s) ?? 0;
      if (!e.last || s.date > e.last) e.last = s.date;
      for (const [p, a] of Object.entries(s.attendance ?? {})) if (a.present) e.who.add(p);
    }
    e.who.delete(e.masterId);
    e.players = e.who.size;
  }
  return [...m.values()].map(({ ids: _i, who: _w, ...r }) => r)
    .sort((a, b) => b.real - a.real || b.played - a.played || b.campaigns - a.campaigns);
}

export interface ProgressPoint { date: string; hours: number; label: string }

/**
 * Evolución de una partida: horas acumuladas tras cada sesión jugada, las horas previstas de su
 * aventura y, si se puede estimar, la recta hasta el fin estimado al ritmo actual.
 */
export function progressSeries(c: WithId<Campaign>, adv: Pick<Adventure, 'plannedHours'> | null | undefined, sessions: WithId<Session>[], now = today()) {
  const pr = progress(c, adv, sessions, now);
  const nums = numberSessions(sessions);
  let acc = 0;
  const points: ProgressPoint[] = [];
  for (const s of sessions.filter(x => x.status === 'played').sort(bySessionDate)) {
    const r = realMin(s);
    if (r == null) continue;
    acc += r;
    points.push({ date: s.date, hours: acc / 60, label: `Sesión ${nums.get(s.id) ?? ''}${s.title ? ` · ${s.title}` : ''}` });
  }
  const target = pr.target != null ? pr.target / 60 : null;
  const last = points.at(-1);
  const estimate = !pr.done && pr.estEnd && target != null && last
    ? [{ date: last.date, hours: last.hours }, { date: pr.estEnd, hours: target }] : null;
  const dates = [points[0]?.date, last?.date, estimate?.[1]?.date, pr.plannedEnd, now].filter((d): d is string => !!d).sort();
  return { pr, points, start: dates[0] ?? now, end: dates.at(-1) ?? now, target, estimate };
}

/** Días entre dos fechas como fracción del total (para colocar fechas en un eje). */
export const datePos = (d: string, from: string, to: string): number => {
  const total = Math.max(1, dayDiff(from, to));
  return dayDiff(from, d) / total;
};

/** Fechas "bonitas" para un eje temporal: primeros de mes, como mucho `max`. */
export function monthTicks(from: string, to: string, max = 6): string[] {
  const out: string[] = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number) as [number, number];
  const months: string[] = [];
  for (;;) {
    if (++m > 12) { m = 1; y++; }
    const d = `${y}-${String(m).padStart(2, '0')}-01`;
    if (d > to) break;
    months.push(d);
    if (months.length > 400) break;
  }
  const step = Math.max(1, Math.ceil(months.length / max));
  for (let i = 0; i < months.length; i += step) out.push(months[i]!);
  if (!out.length) out.push(from, addDays(from, Math.max(1, dayDiff(from, to))));
  return out;
}

/** Marcas redondas para un eje de valores (0 … máximo), como mucho `count` + 1. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}
