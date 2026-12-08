/* Partidas y sesiones: horas, asistencia, avance y ritmo.
 *
 * Definiciones:
 *  - Horas previstas: las de la aventura (`plannedHours`), para toda la partida. Las sesiones no tienen
 *    horas previstas propias.
 *  - Horas jugadas de una sesión: su horario de juego (inicio–fin) menos las pausas; si no hay horario,
 *    la duración escrita a mano. Sin nada de eso, la sesión no cuenta en horas.
 *  - Solo cuentan las sesiones jugadas. Las planificadas son futuras; las canceladas se cuentan aparte.
 *  - Asistencia: presentes / convocados (los jugadores que figuran en la sesión).
 */
import type { Adventure, Attendance, Campaign, CampaignMember, CampaignStatus, Character, Session, SessionStatus, WithId } from './types';
import { addDays, dayDiff, span, today } from './time';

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

export function newAdventure(gameId: string, name: string, plannedHours?: number, place: Pick<Adventure, 'sagaId' | 'arcId' | 'order'> = {}): Data<Adventure> {
  const out: Data<Adventure> = { gameId, name: name.trim(), source: '', description: '' };
  if (plannedHours != null) out.plannedHours = plannedHours;
  if (place.sagaId) {
    out.sagaId = place.sagaId;
    if (place.arcId) out.arcId = place.arcId;
    if (place.order != null) out.order = place.order;
  }
  return out;
}

/** Jugadores de la partida sin repetir (la copia `memberIds`). */
export const memberIdsOf = (members: CampaignMember[]): string[] => [...new Set(members.map(m => m.playerId))];

export function newCampaign(p: {
  name: string; gameId: string; adventureId: string; groupId: string; masterId: string; members: CampaignMember[];
  layoutId?: string;
}): Data<Campaign> {
  return {
    name: p.name.trim(), gameId: p.gameId, adventureId: p.adventureId, groupId: p.groupId, masterId: p.masterId,
    members: p.members, memberIds: memberIdsOf(p.members), layoutId: p.layoutId || undefined, status: 'active',
    description: '', frequencyDays: 7, defaultStartTime: '',
  };
}

/**
 * El personaje que se pone a un jugador en una partida: su ficha activa de ese juego (si tiene varias,
 * la cambiada más recientemente). Sin fichas activas, ninguno.
 */
export function suggestCharacter(playerId: string, gameId: string, chars: WithId<Character>[]): string | undefined {
  const mine = chars.filter(c => c.playerId === playerId && c.gameId === gameId && c.status === 'active');
  return mine.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]?.id;
}

/** Jugadores de la partida + los de la asistencia (la copia `memberIds` de una sesión). */
export const sessionMemberIds = (c: Pick<Campaign, 'memberIds'>, attendance: Record<string, Attendance>): string[] =>
  [...new Set([...c.memberIds, ...Object.keys(attendance)])];

/** Jugadores que han venido a alguna sesión jugada (la copia `attendedIds` de la partida, D68), ordenados. */
export function attendedIdsOf(sessions: Pick<Session, 'status' | 'attendance'>[]): string[] {
  const out = new Set<string>();
  for (const s of sessions) {
    if (s.status !== 'played') continue;
    for (const [pid, a] of Object.entries(s.attendance ?? {})) if (a.present) out.add(pid);
  }
  return [...out].sort();
}

/**
 * Jugadores que figuran en la asistencia de alguna sesión y no están en la partida (no debería pasar, D68):
 * se devuelven como jugadores nuevos de la partida, con el personaje de su sesión más reciente.
 */
export function missingMembers(c: Pick<Campaign, 'members'>, sessions: Session[]): CampaignMember[] {
  const inside = new Set(c.members.map(m => m.playerId));
  const out = new Map<string, CampaignMember>();
  for (const s of [...sessions].sort(bySessionDate)) {
    for (const [pid, a] of Object.entries(s.attendance ?? {})) {
      if (inside.has(pid)) continue;
      const prev = out.get(pid);
      out.set(pid, a.characterId ? { playerId: pid, characterId: a.characterId } : prev ?? { playerId: pid });
    }
  }
  return [...out.values()];
}

/** ¿Ha venido el jugador a alguna sesión jugada de la partida? (entonces no se le puede quitar de ella, D68) */
export const hasAttended = (playerId: string, sessions: Pick<Session, 'status' | 'attendance'>[]): boolean =>
  sessions.some(s => s.status === 'played' && s.attendance?.[playerId]?.present === true);

/**
 * La partida de la siguiente aventura de una campaña (D64): mismo juego, grupo, master, layout y calendario,
 * y los mismos jugadores. Cada uno sigue con su personaje si la ficha sigue activa; si no, su ficha activa
 * más reciente de ese juego.
 */
export function nextCampaignData(c: Campaign, next: WithId<Adventure>, chars: WithId<Character>[]): Data<Campaign> {
  const members: CampaignMember[] = c.members.map(m => {
    const same = m.characterId ? chars.find(ch => ch.id === m.characterId && ch.status === 'active') : undefined;
    const characterId = same?.id ?? suggestCharacter(m.playerId, c.gameId, chars);
    return characterId ? { playerId: m.playerId, characterId } : { playerId: m.playerId };
  });
  const out = newCampaign({ name: next.name, gameId: c.gameId, adventureId: next.id, groupId: c.groupId, masterId: c.masterId, members, layoutId: c.layoutId });
  return { ...out, frequencyDays: c.frequencyDays, defaultStartTime: c.defaultStartTime };
}

/** Sesión nueva con los datos habituales de la partida y todos sus jugadores convocados. */
export function newSession(c: WithId<Campaign>, date = today()): Data<Session> {
  const attendance: Record<string, Attendance> = {};
  for (const m of c.members) attendance[m.playerId] = m.characterId ? { present: true, characterId: m.characterId } : { present: true };
  return {
    campaignId: c.id, memberIds: sessionMemberIds(c, attendance), date, status: date > today() ? 'planned' : 'played', title: '',
    actualStart: c.defaultStartTime, actualEnd: '', attendance, summary: '',
  };
}

/* ---------- horas ---------- */

export function realMin(s: Pick<Session, 'actualStart' | 'actualEnd' | 'breakMinutes' | 'realHours'>): number | null {
  const m = span(s.actualStart, s.actualEnd);
  if (m != null) return Math.max(0, m - (s.breakMinutes ?? 0));
  const h = s.realHours;
  return h != null && h > 0 ? Math.round(h * 60) : null;
}

/* ---------- orden y numeración ---------- */

export const bySessionDate = (a: Session, b: Session): number =>
  (a.date || '').localeCompare(b.date || '')
  || (a.actualStart || '').localeCompare(b.actualStart || '');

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
  /** Minutos jugados sumados y cuántas sesiones jugadas los tienen. */
  real: number;
  withReal: number;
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
  sinceLast: number | null;
}

/** Estadísticas de un conjunto de sesiones (de cualquier estado). */
export function summarize(sessions: Session[], now = today()): Summary {
  const played = sessions.filter(s => s.status === 'played').sort(bySessionDate);
  const out: Summary = {
    played: played.length,
    cancelled: sessions.filter(s => s.status === 'cancelled').length,
    upcoming: sessions.filter(s => s.status === 'planned').sort(bySessionDate),
    real: 0, withReal: 0,
    convocations: 0, presences: 0,
    first: played[0]?.date || null, last: played.at(-1)?.date || null,
    intervals: [], avgInterval: null, medInterval: null, maxInterval: null,
    attendance: null, avgReal: null, sinceLast: null,
  };
  for (const s of played) {
    const r = realMin(s);
    if (r != null) { out.real += r; out.withReal++; }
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
  out.sinceLast = out.last ? dayDiff(out.last, now) : null;
  return out;
}

export interface Progress {
  sum: Summary;
  /** Horas previstas de la aventura, en minutos (null si la aventura no las tiene). */
  target: number | null;
  real: number;
  start?: string | null;
  pct?: number;
  remaining?: number;
  done?: boolean;
  /** Duración media de las sesiones jugadas (minutos), con la que se calcula el resto. */
  perSession?: number;
  /** Sesiones que faltan a esa duración media. */
  sessionsLeft?: number;
  /** Con la periodicidad prevista: fin previsto, lo que se esperaría llevar hoy y diferencia. */
  plannedEnd?: string;
  expectedNow?: number;
  vsPlan?: number;
  /** Al ritmo real (días medios entre sesiones): fin estimado. */
  estEnd?: string | null;
  /** Días de retraso (+) o adelanto (−) del fin estimado respecto al previsto. */
  delayDays?: number;
  /** Minutos jugados por mes desde el inicio. */
  perMonth?: number;
}

/**
 * Avance de una partida hacia las horas previstas de su aventura, con todas sus sesiones.
 * Se usa la duración media real de las sesiones jugadas:
 *  - Plan: sesiones a la periodicidad prevista desde el inicio → fin previsto y lo esperado hoy.
 *  - Estimación: al ritmo real (días medios entre sesiones) → fin estimado.
 * El retraso compara ambas fechas: mide si se juega tan a menudo como se previó.
 */
export function progress(
  c: WithId<Campaign>, adventure: Pick<Adventure, 'plannedHours'> | null | undefined, sessions: Session[], now = today(),
): Progress {
  const sum = summarize(sessions, now);
  const T = adventure?.plannedHours && adventure.plannedHours > 0 ? adventure.plannedHours : null;
  const freq = c.frequencyDays || 0;
  const out: Progress = { sum, target: T != null ? Math.round(T * 60) : null, real: sum.real };
  if (out.target == null) return out;
  const target = out.target;
  // la partida empieza con su primera sesión jugada
  const start = sum.first;
  out.start = start;
  out.pct = sum.real / target;
  out.remaining = Math.max(0, target - sum.real);
  out.done = out.remaining === 0;
  if (start && sum.last) out.perMonth = sum.real / Math.max(1, dayDiff(start, sum.last) / 30.44);
  if (out.done) { out.estEnd = sum.last; return out; }
  const per = sum.avgReal;
  if (!per) return out;
  out.perSession = per;
  out.sessionsLeft = Math.ceil(out.remaining / per);
  if (start && freq) {
    const total = Math.ceil(target / per);
    out.plannedEnd = addDays(start, (total - 1) * freq);
    const elapsed = dayDiff(start, now);
    out.expectedNow = elapsed < 0 ? 0 : Math.min(target, (Math.floor(elapsed / freq) + 1) * per);
    out.vsPlan = sum.real - out.expectedNow;
  }
  const interval = sum.avgInterval ?? (freq || null);
  if (interval) {
    // la próxima sesión: tras la última al ritmo medio, pero no antes de hoy
    let next = sum.last ? addDays(sum.last, interval) : (start && start > now ? start : now);
    if (next < now) next = now;
    out.estEnd = addDays(next, (out.sessionsLeft - 1) * interval);
  }
  if (out.estEnd && out.plannedEnd) out.delayDays = dayDiff(out.plannedEnd, out.estEnd);
  return out;
}

export interface PlayerStats {
  playerId: string;
  /** Convocado / presente en sesiones jugadas. */
  conv: number;
  pres: number;
  real: number;
  last: string | null;
  campaigns: Set<string>;
  pct: number | null;
}

/** Asistencia y horas por jugador (sesiones jugadas). */
export function byPlayer(sessions: Session[]): PlayerStats[] {
  const m = new Map<string, PlayerStats>();
  for (const s of sessions) {
    if (s.status !== 'played') continue;
    const r = realMin(s);
    for (const a of attendanceList(s)) {
      const e = m.get(a.playerId) ?? { playerId: a.playerId, conv: 0, pres: 0, real: 0, last: null, campaigns: new Set<string>(), pct: null };
      e.conv++;
      e.campaigns.add(s.campaignId);
      if (a.present) {
        e.pres++;
        if (r != null) e.real += r;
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
  return mine.map(c => ({ c, d: lastDate(c.id) })).sort((a, b) => b.d.localeCompare(a.d))[0]!.c.layoutId;
}

/**
 * Inicio y fin de una partida: el inicio es la fecha de su primera sesión jugada y el fin, la de la
 * última, solo si la partida está terminada.
 */
export function campaignPeriod(c: Pick<Campaign, 'status'>, sum: Pick<Summary, 'first' | 'last'>): { start: string | null; end: string | null } {
  return { start: sum.first, end: c.status === 'finished' ? sum.last : null };
}

/**
 * Jugadores de una partida con la copia del nombre de su personaje al día (sin claves vacías: la base de
 * datos no admite `undefined`). `nameOf` devuelve null si la ficha ya no existe.
 */
export function withCharacterNames(members: CampaignMember[], nameOf: (characterId: string) => string | null): CampaignMember[] {
  return members.map(m => {
    const out: CampaignMember = { playerId: m.playerId };
    if (m.characterId) {
      out.characterId = m.characterId;
      const n = nameOf(m.characterId);
      if (n) out.characterName = n;
    }
    return out;
  });
}

/** Partidas cuya copia de nombres de personaje no está al día, con sus jugadores ya corregidos. */
export function memberNameUpdates<C extends Pick<Campaign, 'members'> & { id: string }>(
  cs: C[], nameOf: (characterId: string) => string | null,
): { id: string; members: CampaignMember[] }[] {
  const out: { id: string; members: CampaignMember[] }[] = [];
  for (const c of cs) {
    const members = withCharacterNames(c.members, nameOf);
    if (members.some((m, i) => m.characterName !== c.members[i]?.characterName)) out.push({ id: c.id, members });
  }
  return out;
}
