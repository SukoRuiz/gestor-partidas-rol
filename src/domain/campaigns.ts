/* Partidas y sesiones: horas, asistencia, avance y ritmo.
 *
 * Definiciones (las mismas que la web anterior):
 *  - Horas previstas de una sesión: su horario previsto (inicio–fin); si no hay, la duración prevista
 *    por sesión de su partida.
 *  - Horas reales: horario real (inicio–fin) menos las pausas; si no hay horario, la duración escrita
 *    a mano. Sin nada de eso, la sesión no cuenta en horas reales.
 *  - Solo cuentan las sesiones jugadas. Las planificadas son futuras; las canceladas se cuentan aparte.
 *  - Asistencia: presentes / convocados (los jugadores que figuran en la sesión).
 */
import type { Adventure, Attendance, Campaign, CampaignMember, CampaignStatus, Character, Session, SessionStatus, WithId } from './types';
import { addDays, addMinutes, dayDiff, span, today } from './time';

type Data<T> = Omit<T, 'createdAt' | 'updatedAt' | 'updatedBy'>;

export const FREQUENCIES: { days: number; label: string }[] = [
  { days: 7, label: 'Semanal' },
  { days: 14, label: 'Quincenal' },
  { days: 21, label: 'Cada 3 semanas' },
  { days: 30, label: 'Mensual' },
  { days: 0, label: 'Irregular' },
];
export const frequencyLabel = (days: number): string =>
  FREQUENCIES.find(f => f.days === days)?.label ?? (days > 0 ? `Cada ${days} días` : 'Irregular');

export const CAMPAIGN_STATUS: { id: CampaignStatus; label: string; tone?: 'ok' | 'muted' }[] = [
  { id: 'active', label: 'Activa', tone: 'ok' },
  { id: 'paused', label: 'En pausa', tone: 'muted' },
  { id: 'finished', label: 'Terminada', tone: 'muted' },
];
export const campaignStatusLabel = (s: CampaignStatus): string => CAMPAIGN_STATUS.find(x => x.id === s)?.label ?? s;

export const SESSION_STATUS: { id: SessionStatus; label: string }[] = [
  { id: 'played', label: 'Jugada' },
  { id: 'planned', label: 'Planificada' },
  { id: 'cancelled', label: 'Cancelada' },
];
export const sessionStatusLabel = (s: SessionStatus): string => SESSION_STATUS.find(x => x.id === s)?.label ?? s;

/* ---------- datos nuevos ---------- */

export function newAdventure(gameId: string, name: string, duration = '', origin = ''): Data<Adventure> {
  return { gameId, name: name.trim(), duration, origin, source: '', description: '', notes: '' };
}

/** Jugadores de la partida sin repetir (la copia `memberIds`). */
export const memberIdsOf = (members: CampaignMember[]): string[] => [...new Set(members.map(m => m.playerId))];

export function newCampaign(p: {
  name: string; gameId: string; adventureId: string; groupId: string; masterId: string; members: CampaignMember[];
  layoutId?: string; startDate?: string;
}): Data<Campaign> {
  return {
    name: p.name.trim(), gameId: p.gameId, adventureId: p.adventureId, groupId: p.groupId, masterId: p.masterId,
    members: p.members, memberIds: memberIdsOf(p.members), layoutId: p.layoutId || undefined, status: 'active',
    description: '', startDate: p.startDate ?? today(), endDate: '', frequencyDays: 7, plannedSessionHours: 4,
    targetHours: undefined, defaultStartTime: '',
  };
}

/** El personaje que se propone para un jugador en una partida: si tiene una sola ficha activa de ese juego. */
export function suggestCharacter(playerId: string, gameId: string, chars: WithId<Character>[]): string | undefined {
  const mine = chars.filter(c => c.playerId === playerId && c.gameId === gameId && c.status === 'active');
  return mine.length === 1 ? mine[0]!.id : undefined;
}

/** Jugadores de la partida + los de la asistencia (la copia `memberIds` de una sesión). */
export const sessionMemberIds = (c: Pick<Campaign, 'memberIds'>, attendance: Record<string, Attendance>): string[] =>
  [...new Set([...c.memberIds, ...Object.keys(attendance)])];

/** Sesión nueva con los datos habituales de la partida y todos sus jugadores convocados. */
export function newSession(c: WithId<Campaign>, date = today()): Data<Session> {
  const attendance: Record<string, Attendance> = {};
  for (const m of c.members) attendance[m.playerId] = m.characterId ? { present: true, characterId: m.characterId } : { present: true };
  return {
    campaignId: c.id, memberIds: sessionMemberIds(c, attendance), date, status: date > today() ? 'planned' : 'played', title: '',
    plannedStart: c.defaultStartTime,
    plannedEnd: addMinutes(c.defaultStartTime, c.plannedSessionHours != null ? c.plannedSessionHours * 60 : undefined),
    actualStart: '', actualEnd: '', attendance, notes: '',
  };
}

/* ---------- horas ---------- */

export function plannedMin(s: Pick<Session, 'plannedStart' | 'plannedEnd'>, c?: Pick<Campaign, 'plannedSessionHours'> | null): number | null {
  const m = span(s.plannedStart, s.plannedEnd);
  if (m != null) return m;
  const h = c?.plannedSessionHours;
  return h != null && h > 0 ? Math.round(h * 60) : null;
}

export function realMin(s: Pick<Session, 'actualStart' | 'actualEnd' | 'breakMinutes' | 'realHours'>): number | null {
  const m = span(s.actualStart, s.actualEnd);
  if (m != null) return Math.max(0, m - (s.breakMinutes ?? 0));
  const h = s.realHours;
  return h != null && h > 0 ? Math.round(h * 60) : null;
}

/* ---------- orden y numeración ---------- */

export const bySessionDate = (a: Session, b: Session): number =>
  (a.date || '').localeCompare(b.date || '')
  || (a.plannedStart || a.actualStart || '').localeCompare(b.plannedStart || b.actualStart || '');

/** Número de cada sesión dentro de su partida (las canceladas no se numeran). */
export function numberSessions(sessions: WithId<Session>[]): Map<string, number> {
  const n = new Map<string, number>(), count = new Map<string, number>();
  for (const s of [...sessions].sort(bySessionDate)) {
    if (s.status === 'cancelled') continue;
    const k = (count.get(s.campaignId) ?? 0) + 1;
    count.set(s.campaignId, k);
    n.set(s.id, k);
  }
  return n;
}

export const attendanceList = (s: Pick<Session, 'attendance'>): (Attendance & { playerId: string })[] =>
  Object.entries(s.attendance ?? {}).map(([playerId, a]) => ({ playerId, ...a }));

/** Última sesión jugada (fecha) y próxima planificada (desde hoy) de una lista de sesiones. */
export function lastAndNext(sessions: Session[], now = today()): { last: string | null; next: (Session & { id?: string }) | null } {
  const sorted = [...sessions].sort(bySessionDate);
  const last = sorted.filter(s => s.status === 'played' && s.date).at(-1)?.date ?? null;
  const next = sorted.find(s => s.status === 'planned' && s.date >= now) ?? null;
  return { last, next };
}

/** Partidas en orden: activas, en pausa y terminadas; dentro, la jugada más recientemente primero. */
export function sortCampaigns<T extends Pick<Campaign, 'status' | 'name'>>(list: T[], lastOf: (c: T) => string | null): T[] {
  const order: Record<CampaignStatus, number> = { active: 0, paused: 1, finished: 2 };
  return list.map(c => ({ c, last: lastOf(c) ?? '' }))
    .sort((a, b) => order[a.c.status] - order[b.c.status] || b.last.localeCompare(a.last)
      || a.c.name.localeCompare(b.c.name, 'es', { sensitivity: 'base' }))
    .map(x => x.c);
}

/* ---------- agregados ---------- */

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b), m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
};

export interface Summary {
  played: number;
  cancelled: number;
  upcoming: Session[];
  /** Minutos previstos y reales sumados (de las jugadas que los tienen). */
  planned: number;
  real: number;
  withPlanned: number;
  withReal: number;
  /** Solo sesiones con ambos valores, para comparar. */
  cmpPlanned: number;
  cmpReal: number;
  cmpCount: number;
  convocations: number;
  presences: number;
  first: string | null;
  last: string | null;
  intervals: number[];
  avgInterval: number | null;
  medInterval: number | null;
  maxInterval: number | null;
  attendance: number | null;
  avgReal: number | null;
  avgPlanned: number | null;
  deviation: number | null;
  deviationPct: number | null;
  sinceLast: number | null;
}

/** Estadísticas de un conjunto de sesiones (de cualquier estado). */
export function summarize(sessions: Session[], campaignsById: Map<string, Pick<Campaign, 'plannedSessionHours'>>, now = today()): Summary {
  const played = sessions.filter(s => s.status === 'played').sort(bySessionDate);
  const out: Summary = {
    played: played.length,
    cancelled: sessions.filter(s => s.status === 'cancelled').length,
    upcoming: sessions.filter(s => s.status === 'planned').sort(bySessionDate),
    planned: 0, real: 0, withPlanned: 0, withReal: 0, cmpPlanned: 0, cmpReal: 0, cmpCount: 0,
    convocations: 0, presences: 0,
    first: played[0]?.date || null, last: played.at(-1)?.date || null,
    intervals: [], avgInterval: null, medInterval: null, maxInterval: null,
    attendance: null, avgReal: null, avgPlanned: null, deviation: null, deviationPct: null, sinceLast: null,
  };
  for (const s of played) {
    const p = plannedMin(s, campaignsById.get(s.campaignId)), r = realMin(s);
    if (p != null) { out.planned += p; out.withPlanned++; }
    if (r != null) { out.real += r; out.withReal++; }
    if (p != null && r != null) { out.cmpPlanned += p; out.cmpReal += r; out.cmpCount++; }
    const att = attendanceList(s);
    out.convocations += att.length;
    out.presences += att.filter(a => a.present).length;
  }
  // periodicidad: días entre sesiones jugadas consecutivas (dos el mismo día cuentan como una)
  const dates = [...new Set(played.map(s => s.date).filter(Boolean))];
  for (let i = 1; i < dates.length; i++) out.intervals.push(dayDiff(dates[i - 1]!, dates[i]!));
  if (out.intervals.length) {
    out.avgInterval = out.intervals.reduce((a, b) => a + b, 0) / out.intervals.length;
    out.medInterval = median(out.intervals);
    out.maxInterval = Math.max(...out.intervals);
  }
  out.attendance = out.convocations ? out.presences / out.convocations : null;
  out.avgReal = out.withReal ? out.real / out.withReal : null;
  out.avgPlanned = out.withPlanned ? out.planned / out.withPlanned : null;
  out.deviation = out.cmpCount ? out.cmpReal - out.cmpPlanned : null;
  out.deviationPct = out.cmpPlanned ? out.deviation! / out.cmpPlanned : null;
  out.sinceLast = out.last ? dayDiff(out.last, now) : null;
  return out;
}

export interface Progress {
  sum: Summary;
  /** Objetivo en minutos (null si la partida no tiene horas totales previstas). */
  target: number | null;
  real: number;
  start?: string | null;
  pct?: number;
  remaining?: number;
  done?: boolean;
  /** Plan: sesiones previstas, fin previsto, lo que se esperaría llevar hoy y diferencia. */
  plannedSessions?: number;
  plannedEnd?: string;
  expectedNow?: number;
  vsPlan?: number;
  /** Estimación al ritmo real. */
  sessionsLeft?: number;
  estEnd?: string | null;
  /** Días de retraso (+) o adelanto (−) del fin estimado respecto al previsto. */
  delayDays?: number;
  /** Minutos reales por mes desde el inicio. */
  perMonth?: number;
}

/**
 * Avance de una partida hacia su objetivo de horas (`targetHours`), con todas sus sesiones.
 *  - Plan: con la duración prevista por sesión y la periodicidad, las sesiones previstas, la fecha de
 *    fin prevista y lo que se esperaría llevar hoy.
 *  - Estimación: al ritmo real (duración media y días medios entre sesiones), las sesiones que faltan
 *    y la fecha de fin estimada.
 */
export function progress(c: WithId<Campaign>, sessions: Session[], now = today()): Progress {
  const sum = summarize(sessions, new Map([[c.id, c]]), now);
  const T = c.targetHours && c.targetHours > 0 ? c.targetHours : null;
  const per = c.plannedSessionHours && c.plannedSessionHours > 0 ? c.plannedSessionHours : null;
  const freq = c.frequencyDays || 0;
  const out: Progress = { sum, target: T != null ? T * 60 : null, real: sum.real };
  if (out.target == null) return out;
  const target = out.target;
  const start = c.startDate || sum.first || null;
  out.start = start;
  out.pct = sum.real / target;
  out.remaining = Math.max(0, target - sum.real);
  out.done = out.remaining === 0;
  if (per) {
    out.plannedSessions = Math.ceil(target / (per * 60));
    if (start && freq) {
      out.plannedEnd = addDays(start, (out.plannedSessions - 1) * freq);
      const elapsed = dayDiff(start, now);
      out.expectedNow = elapsed < 0 ? 0 : Math.min(target, (Math.floor(elapsed / freq) + 1) * per * 60);
      out.vsPlan = sum.real - out.expectedNow;
    }
  }
  const avg = sum.avgReal ?? (per ? per * 60 : null);
  const interval = sum.avgInterval ?? (freq || null);
  if (out.done) out.estEnd = sum.last;
  else if (avg) {
    out.sessionsLeft = Math.ceil(out.remaining / avg);
    if (interval) {
      // la próxima sesión: tras la última al ritmo medio, pero no antes de hoy
      let next = sum.last ? addDays(sum.last, interval) : (start && start > now ? start : now);
      if (next < now) next = now;
      out.estEnd = addDays(next, (out.sessionsLeft - 1) * interval);
    }
  }
  if (out.estEnd && out.plannedEnd) out.delayDays = dayDiff(out.plannedEnd, out.estEnd);
  if (start && sum.last) out.perMonth = sum.real / Math.max(1, dayDiff(start, sum.last) / 30.44);
  return out;
}

export interface PlayerStats {
  playerId: string;
  /** Convocado / presente en sesiones jugadas. */
  conv: number;
  pres: number;
  real: number;
  planned: number;
  last: string | null;
  campaigns: Set<string>;
  pct: number | null;
}

/** Asistencia y horas por jugador (sesiones jugadas). */
export function byPlayer(sessions: Session[], campaignsById: Map<string, Pick<Campaign, 'plannedSessionHours'>>): PlayerStats[] {
  const m = new Map<string, PlayerStats>();
  for (const s of sessions) {
    if (s.status !== 'played') continue;
    const r = realMin(s), p = plannedMin(s, campaignsById.get(s.campaignId));
    for (const a of attendanceList(s)) {
      const e = m.get(a.playerId) ?? { playerId: a.playerId, conv: 0, pres: 0, real: 0, planned: 0, last: null, campaigns: new Set<string>(), pct: null };
      e.conv++;
      e.campaigns.add(s.campaignId);
      if (a.present) {
        e.pres++;
        if (r != null) e.real += r;
        if (p != null) e.planned += p;
        if (!e.last || s.date > e.last) e.last = s.date;
      }
      m.set(a.playerId, e);
    }
  }
  return [...m.values()].map(e => ({ ...e, pct: e.conv ? e.pres / e.conv : null }));
}

/**
 * Layout con el que se ve una ficha: el de la partida activa con la sesión más reciente en la que está
 * (como miembro con ese personaje). Undefined = el layout por defecto del juego.
 */
export function campaignLayoutFor(characterId: string, campaigns: WithId<Campaign>[], sessions: Session[]): string | undefined {
  const mine = campaigns.filter(c => c.status === 'active' && c.layoutId && c.members.some(m => m.characterId === characterId));
  if (!mine.length) return undefined;
  const lastDate = (cid: string) => sessions.filter(s => s.campaignId === cid && s.status !== 'cancelled').reduce((d, s) => (s.date > d ? s.date : d), '');
  return mine.map(c => ({ c, d: lastDate(c.id) || c.startDate || '' })).sort((a, b) => b.d.localeCompare(a.d))[0]!.c.layoutId;
}
