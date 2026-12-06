/* Lienzo del editor de layouts: la imagen de la página y, encima, las zonas de datos.
 *  - Arrastrar en un hueco: dibuja una zona nueva.
 *  - Arrastrar una zona: moverla; sus esquinas: cambiar el tamaño; en las tablas, las separaciones de columnas.
 *  - Teclado: flechas mueven (Mayús ×10), Alt+flechas cambian el tamaño, Supr borra, Ctrl+D duplica.
 * Posiciones y tamaños en px enteros. Colores (D63): amarillo normal, verde editable por el jugador, gris no imprimible,
 * rojo seleccionada; el borde conserva el color del tipo de campo. */
import type { FieldDef, LayoutPage, Zone } from '@/domain/types';
import { MIN_ZONE, clamp, dragDivider, fieldOf, fitInPage, tableColumns, tableRows, zoneBorderTone, zoneTone } from '@/domain/layouts';

export type Rect = Pick<Zone, 'x' | 'y' | 'w' | 'h'>;
type Handle = 'nw' | 'ne' | 'sw' | 'se';

export interface CanvasProps {
  page: LayoutPage;
  image: string | null | undefined;
  fields: FieldDef[];
  scale: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Cambia la página. `gesture`: 'start' al empezar un arrastre (para deshacer), 'move' durante él. */
  onPage: (fn: (p: LayoutPage) => LayoutPage, gesture?: 'start' | 'move') => void;
  onDraw: (r: Rect) => void;
  onKey: (e: KeyboardEvent) => void;
}

const px = (n: number) => `${n}px`;
const r = Math.round;

export function LayoutCanvas(p: CanvasProps) {
  const { page, scale } = p;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const inner = e.currentTarget as HTMLElement;
    const box = inner.getBoundingClientRect();
    const P = (ev: PointerEvent) => ({ x: (ev.clientX - box.left) / scale, y: (ev.clientY - box.top) / scale });
    const p0 = P(e);
    const t = e.target as HTMLElement;
    const zoneEl = t.closest<HTMLElement>('[data-zone]');
    const zid = zoneEl?.dataset.zone ?? null;
    const handle = t.dataset.handle as Handle | undefined;
    const divider = t.dataset.div !== undefined ? Number(t.dataset.div) : -1;
    const start = zid ? page.zones.find(z => z.id === zid) : undefined;
    inner.focus({ preventScroll: true });
    e.preventDefault();
    try { inner.setPointerCapture(e.pointerId); } catch { /* ya liberado */ }

    let draw: HTMLDivElement | null = null;
    let started = false;
    if (zid) p.onSelect(zid);
    else {
      draw = document.createElement('div');
      draw.className = 'lz lz-drawing';
      inner.appendChild(draw);
    }

    const zonePatch = (fn: (z: Zone) => Zone) => {
      p.onPage(pg => ({ ...pg, zones: pg.zones.map(z => (z.id === zid ? fn(z) : z)) }), started ? 'move' : 'start');
      started = true;
    };

    const move = (ev: PointerEvent) => {
      const q = P(ev);
      const dx = q.x - p0.x, dy = q.y - p0.y;
      if (draw) {
        const x = clamp(Math.min(p0.x, q.x), 0, page.width), y = clamp(Math.min(p0.y, q.y), 0, page.height);
        Object.assign(draw.style, { left: px(x), top: px(y), width: px(Math.abs(dx)), height: px(Math.abs(dy)) });
        return;
      }
      if (!start || (!started && Math.abs(dx) + Math.abs(dy) < 2)) return;
      if (divider >= 0) {
        const f = fieldOf(p.fields, start.field);
        if (f) zonePatch(z => ({ ...z, columns: dragDivider(start, f, divider, dx) }));
      } else if (handle) {
        let { x, y, w, h } = start;
        if (handle.includes('w')) { x = r(clamp(start.x + dx, 0, start.x + start.w - MIN_ZONE)); w = start.w + start.x - x; }
        if (handle.includes('e')) w = r(clamp(start.w + dx, MIN_ZONE, page.width - start.x));
        if (handle.includes('n')) { y = r(clamp(start.y + dy, 0, start.y + start.h - MIN_ZONE)); h = start.h + start.y - y; }
        if (handle.includes('s')) h = r(clamp(start.h + dy, MIN_ZONE, page.height - start.y));
        zonePatch(z => ({ ...z, x, y, w, h }));
      } else {
        zonePatch(z => ({ ...z, x: r(clamp(start.x + dx, 0, page.width - z.w)), y: r(clamp(start.y + dy, 0, page.height - z.h)) }));
      }
    };
    const up = (ev: PointerEvent) => {
      inner.removeEventListener('pointermove', move);
      inner.removeEventListener('pointerup', up);
      inner.removeEventListener('pointercancel', up);
      if (!draw) return;
      draw.remove();
      const q = P(ev);
      const rect = { x: Math.min(p0.x, q.x), y: Math.min(p0.y, q.y), w: Math.abs(q.x - p0.x), h: Math.abs(q.y - p0.y) };
      if (rect.w >= MIN_ZONE && rect.h >= MIN_ZONE) p.onDraw(fitInPage(rect, page));
      else p.onSelect(null);
    };
    inner.addEventListener('pointermove', move);
    inner.addEventListener('pointerup', up);
    inner.addEventListener('pointercancel', up);
  };

  return (
    <div class="lc" style={{ width: px(page.width * scale), height: px(page.height * scale) }}>
      <div class="lc-inner" tabIndex={0} aria-label="Página del layout: arrastra para dibujar zonas"
        style={{ width: px(page.width), height: px(page.height), transform: `scale(${scale})`, '--inv': String(1 / scale) }}
        onPointerDown={onPointerDown} onKeyDown={p.onKey}>
        {p.image ? <img class="sheet-bg" src={p.image} alt="" draggable={false} /> : <div class="lc-blank" />}
        {page.zones.map(z => <ZoneBox key={z.id} z={z} field={fieldOf(p.fields, z.field)} selected={z.id === p.selected} />)}
      </div>
    </div>
  );
}

function ZoneBox({ z, field, selected }: { z: Zone; field: FieldDef | null; selected: boolean }) {
  const label = field ? field.label : z.field ? `Campo borrado (${z.field})` : 'Sin campo';
  const cls = `lz lz-${z.kind} lz-t-${zoneTone(z, field, selected)} lz-b-${zoneBorderTone(field)}${z.printable ? '' : ' lz-np'}${selected ? ' sel' : ''}`;
  let extra = null;
  if (z.kind === 'table' && field) {
    const cols = tableColumns(z, field);
    const total = cols.reduce((a, c) => a + c.zoneWidth, 0) || 1;
    const rows = tableRows(z, field);
    let x = 0;
    extra = (
      <>
        {Array.from({ length: rows - 1 }, (_, i) => <i key={`r${i}`} class="lz-row" style={{ top: `${((i + 1) / rows) * 100}%` }} />)}
        {cols.map((c, j) => {
          const left = x;
          x += c.zoneWidth / total;
          return (
            <span key={c.key}>
              <span class="lz-col" style={{ left: `${left * 100}%`, width: `${(c.zoneWidth / total) * 100}%`, height: `${100 / rows}%` }}>{c.label}</span>
              {j < cols.length - 1 && selected && <i class="lz-div" data-div={j} style={{ left: `${x * 100}%` }} title="Arrastra para cambiar el ancho de las columnas" />}
            </span>
          );
        })}
      </>
    );
  }
  return (
    <div class={cls} data-zone={z.id} style={{ left: px(z.x), top: px(z.y), width: px(z.w), height: px(z.h) }}
      title={`${label}${field?.playerEditable ? ' · lo edita el jugador' : ''}${z.printable ? '' : ' · no se imprime'}`}>
      {extra}
      <span class="lz-label">{label}</span>
      {selected && (['nw', 'ne', 'sw', 'se'] as const).map(h => <i key={h} class={`lz-h lz-${h}`} data-handle={h} />)}
    </div>
  );
}
