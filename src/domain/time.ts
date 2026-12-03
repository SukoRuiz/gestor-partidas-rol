/* Fechas (ISO, AAAA-MM-DD) y horas ("HH:MM"), y cómo se escriben en español. Sin zonas horarias:
 * una fecha es un día del calendario y se trata a mediodía para evitar saltos de horario de verano. */

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Minutos desde medianoche de una hora "HH:MM" (o null si no es válida). */
export function toMinutes(t: string | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '');
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Minutos entre dos horas "HH:MM" (si el fin es menor o igual, pasa de medianoche). */
export function span(a: string | undefined, b: string | undefined): number | null {
  const x = toMinutes(a), y = toMinutes(b);
  if (x == null || y == null) return null;
  return y > x ? y - x : y + 1440 - x;
}

/** Suma minutos a una hora "HH:MM" (vuelta a las 00:00 si pasa de medianoche). Vacío si no se puede. */
export function addMinutes(hhmm: string | undefined, min: number | undefined): string {
  const t = toMinutes(hhmm);
  if (t == null || !(min != null && min > 0)) return '';
  const r = (t + Math.round(min)) % 1440;
  return `${pad2(Math.floor(r / 60))}:${pad2(r % 60)}`;
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export const today = (): string => isoDate(new Date());

const noon = (iso: string) => new Date(`${iso}T12:00:00`);

export function addDays(iso: string, days: number): string {
  const d = noon(iso);
  d.setDate(d.getDate() + Math.round(days));
  return isoDate(d);
}

/** Días de `a` a `b` (positivo si `b` es posterior). */
export function dayDiff(a: string, b: string): number {
  return Math.round((noon(b).getTime() - noon(a).getTime()) / 86400000);
}

/** Lee un número escrito por una persona ("3,5" o "3.5"); undefined si está vacío o no es válido. */
export function parseNumber(v: string | number | undefined): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const n = parseFloat(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/* ---------- formato ---------- */

const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });

export const fmtNum = (n: number | null | undefined, decimals: 0 | 1 = 1): string =>
  n == null || !Number.isFinite(n) ? '—' : (decimals ? nf1 : nf0).format(n);

/** Minutos como horas decimales: "37,5 h". */
export const fmtHours = (min: number | null | undefined): string => (min == null ? '—' : `${fmtNum(min / 60)} h`);

/** Duración corta: "3 h 45 min". */
export function fmtDuration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—';
  const a = Math.round(Math.abs(min));
  const h = Math.floor(a / 60), m = a % 60;
  const s = [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
  return min < 0 ? `−${s}` : s;
}

/** Diferencia con signo: "+15 min", "−1 h". */
export const fmtSigned = (min: number | null | undefined): string =>
  min == null ? '—' : `${min > 0 ? '+' : ''}${fmtDuration(min)}`;

export const fmtPct = (x: number | null | undefined): string =>
  x == null || !Number.isFinite(x) ? '—' : `${nf0.format(x * 100)} %`;

/** "3 dic 2026" (o con otras opciones de formato). */
export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  if (!iso) return '—';
  const d = noon(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('es-ES', opts);
}

/** "jue 3 dic" (sin año si es el año en curso). */
export function fmtDay(iso: string | null | undefined, now = today()): string {
  if (!iso) return '—';
  const sameYear = iso.slice(0, 4) === now.slice(0, 4);
  return fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "hoy", "mañana", "ayer", "dentro de 5 días", "hace 3 días". */
export function fmtRelativeDay(iso: string, now = today()): string {
  const d = dayDiff(now, iso);
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  if (d === -1) return 'ayer';
  return d > 0 ? `dentro de ${d} días` : `hace ${-d} días`;
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
