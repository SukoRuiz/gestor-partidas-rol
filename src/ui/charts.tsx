/* Gráficos sencillos en SVG (sin librerías): columnas, línea de avance, barras de proporción.
 * Marcas finas, rejilla tenue, un solo color para una sola serie (oro) y aviso al pasar el ratón
 * o al enfocar con el teclado. Los valores también están en las tablas de debajo. */
import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { datePos, monthTicks, niceTicks } from '@/domain/stats';
import { fmtDate } from '@/domain/time';

/** Ancho disponible del contenedor (se recalcula al cambiar el tamaño). */
function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

interface Tip { x: number; y: number; lines: ComponentChildren[] }

function Tooltip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x, 90), Math.max(90, width - 90));
  return (
    <div class="chart-tip" style={{ left: `${left}px`, top: `${tip.y}px` }} role="status">
      {tip.lines.map((l, i) => <div key={i} class={i === 0 ? 'chart-tip-main' : ''}>{l}</div>)}
    </div>
  );
}

const PAD = { top: 18, right: 8, bottom: 26, left: 40 };

/** Columna con la punta redondeada (4 px) y la base recta. */
const colPath = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

export interface ColumnItem { key: string; label: string; value: number; tip: ComponentChildren[] }

/** Columnas verticales de una sola serie, con eje Y redondo y etiqueta solo en la mayor. */
export function ColumnChart({ items, yFmt, height = 220, label }: {
  items: ColumnItem[]; yFmt: (v: number) => string; height?: number; label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...items.map(i => i.value));
  const ticks = niceTicks(max);
  const top = ticks.at(-1) || 1;
  const iw = Math.max(0, width - PAD.left - PAD.right), ih = height - PAD.top - PAD.bottom;
  const band = items.length ? iw / items.length : 0;
  const cw = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => PAD.top + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(items.length / Math.max(1, Math.floor(iw / 46))));
  const maxIdx = items.reduce((b, it, i) => (it.value > (items[b]?.value ?? -1) ? i : b), 0);
  const h = hover != null ? items[hover] : null;
  return (
    <div class="chart" ref={ref} onPointerLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {ticks.map(t => (
            <g key={t}>
              <line class="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text class="chart-axis" x={PAD.left - 6} y={y(t) + 4} text-anchor="end">{yFmt(t)}</text>
            </g>
          ))}
          {items.map((it, i) => {
            const x = PAD.left + i * band + (band - cw) / 2;
            const hh = Math.max(0, y(0) - y(it.value));
            return (
              <g key={it.key}>
                {hh > 0 && <path class={`chart-col ${hover === i ? 'on' : ''}`} d={colPath(x, y(it.value), cw, hh)} />}
                {i === maxIdx && it.value > 0 && items.length > 1 && (
                  <text class="chart-value" x={x + cw / 2} y={y(it.value) - 5} text-anchor="middle">{yFmt(it.value)}</text>
                )}
                {i % every === 0 && <text class="chart-axis" x={x + cw / 2} y={height - 8} text-anchor="middle">{it.label}</text>}
                <rect class="chart-hit" x={PAD.left + i * band} y={PAD.top} width={band} height={ih} tabIndex={0}
                  aria-label={it.tip.filter(t => typeof t === 'string').join('. ')}
                  onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip tip={h && hover != null ? { x: PAD.left + hover * band + band / 2, y: y(h.value), lines: h.tip } : null} width={width} />
    </div>
  );
}

export interface LinePoint { date: string; hours: number; label: string }

/**
 * Avance de una partida: horas acumuladas (línea de oro con puntos), horas previstas (línea de
 * referencia) y estimación hasta el fin al ritmo actual (línea tenue).
 */
export function ProgressChart({ points, target, estimate, start, end, label, height = 240 }: {
  points: LinePoint[]; target: number | null; estimate: { date: string; hours: number }[] | null;
  start: string; end: string; label: string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(target ?? 0, ...points.map(p => p.hours), 1);
  const ticks = niceTicks(max);
  const top = ticks.at(-1) || 1;
  const pad = { ...PAD, right: 16 };
  const iw = Math.max(0, width - pad.left - pad.right), ih = height - pad.top - pad.bottom;
  const x = (d: string) => pad.left + datePos(d, start, end) * iw;
  const y = (v: number) => pad.top + ih - (v / top) * ih;
  const path = (ps: { date: string; hours: number }[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p.hours)}`).join('');
  const line = [{ date: start, hours: 0 }, ...points];
  const months = monthTicks(start, end, Math.max(2, Math.floor(iw / 80)));
  const onMove = (e: PointerEvent) => {
    if (!points.length) return;
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i; });
    setHover(best);
  };
  const hp = hover != null ? points[hover] : null;
  return (
    <div class="chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line class="chart-grid" x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} />
              <text class="chart-axis" x={pad.left - 6} y={y(t) + 4} text-anchor="end">{`${t} h`}</text>
            </g>
          ))}
          {months.map(d => <text key={d} class="chart-axis" x={x(d)} y={height - 8} text-anchor="middle">{fmtDate(d, { month: 'short', year: '2-digit' })}</text>)}
          {target != null && (
            <g>
              <line class="chart-ref" x1={pad.left} x2={width - pad.right} y1={y(target)} y2={y(target)} />
              <text class="chart-axis" x={width - pad.right} y={y(target) - 6} text-anchor="end">{`Previstas ${target} h`}</text>
            </g>
          )}
          {estimate && <path class="chart-line-est" d={path(estimate)} />}
          <path class="chart-line" d={path(line)} />
          {points.map((p, i) => <circle key={i} class={`chart-dot ${hover === i ? 'on' : ''}`} cx={x(p.date)} cy={y(p.hours)} r={hover === i ? 5.5 : 4} />)}
          {hp && <line class="chart-cross" x1={x(hp.date)} x2={x(hp.date)} y1={pad.top} y2={pad.top + ih} />}
          <rect x={pad.left} y={pad.top} width={iw} height={ih} fill="transparent" />
        </svg>
      )}
      <Tooltip tip={hp ? { x: x(hp.date), y: y(hp.hours), lines: [`${hp.hours.toLocaleString('es-ES', { maximumFractionDigits: 1 })} h`, hp.label, fmtDate(hp.date)] } : null} width={width} />
    </div>
  );
}

/** Lista de proporciones: nombre, barra (0–1) y texto, alineadas. */
export function MeterList({ rows }: { rows: { key: string; label: ComponentChildren; value: number | null; text: string; title?: string }[] }) {
  return (
    <div class="meters">
      {rows.map(r => (
        <div key={r.key} class="meter-row" title={r.title}>
          <span class="meter-label">{r.label}</span>
          <span class="meter"><i style={{ width: `${Math.min(1, Math.max(0, r.value ?? 0)) * 100}%` }} /></span>
          <span class="meter-text">{r.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Barra fina dividida en partes (sin texto: las cifras van al lado). */
export function SegBar({ parts, label }: { parts: { key: string; value: number; color: string; label: string }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <span class="segbar" role="img" aria-label={`${label}: ${parts.filter(p => p.value).map(p => `${p.label} ${p.value}`).join(', ')}`}>
      {parts.filter(p => p.value > 0).map(p => (
        <i key={p.key} style={{ flexGrow: String(p.value / Math.max(1, total)), background: p.color }} title={`${p.label}: ${p.value}`} />
      ))}
    </span>
  );
}

/** Leyenda: muestra del color (o una raya, para líneas) y el nombre. */
export function Legend({ items }: { items: { key: string; label: string; color?: string; kind?: 'rect' | 'line' | 'ref' }[] }) {
  return (
    <div class="legend">
      {items.map(i => (
        <span key={i.key}><i class={`key-${i.kind ?? 'rect'}`} style={i.color ? { background: i.color } : undefined} />{i.label}</span>
      ))}
    </div>
  );
}
