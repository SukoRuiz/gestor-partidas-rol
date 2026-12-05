/* Una página de ficha: la imagen de la plantilla y, encima, los datos del personaje en sus zonas.
 *
 * Modos:
 *  - edit: se puede rellenar (solo los campos que `canEdit` permite; el resto se ve como en view).
 *  - view: solo lectura.
 *  - print: solo lectura, para imprimir o exportar: las zonas no imprimibles salen en blanco.
 * Las coordenadas son px de la página; la página entera se escala con `scale`. */
import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { FieldDef, FieldValue, LayoutPage, Portrait, Zone } from '@/domain/types';
import { alignOf, autoFontSize, fieldOf, tableCells, type Cell } from '@/domain/layouts';
import { asBool, asRows, asText, setCell, stepsTotal } from '@/domain/characters';
import { withFormulas } from '@/domain/formula';
import { renderMarkdown } from '@/domain/markdown';
import { fitBox, fitLine, onFontsReady } from './fit';
import { Icon, type IconName } from '@/ui/Icon';

export type SheetMode = 'edit' | 'view' | 'print';

export interface PortraitActions {
  load(): void;
  set(patch: Partial<Pick<Portrait, 'fit' | 'x' | 'y'>>): void;
  remove(): void;
  drop(file: File): void;
}

export interface SheetProps {
  page: LayoutPage;
  /** Imagen de la plantilla (data URL) o null si la página no tiene. */
  image?: string | null;
  fields: FieldDef[];
  values: Record<string, FieldValue>;
  portrait?: Portrait | null;
  mode: SheetMode;
  scale: number;
  /** Clase del estilo de texto (ver SheetStyle). */
  scope: string;
  /** Tamaño de letra de partida de los textos largos. */
  baseSize: number;
  canEdit?: (key: string) => boolean;
  onChange?: (key: string, value: FieldValue) => void;
  /** Abrir el editor de un texto largo. */
  onEditText?: (field: FieldDef) => void;
  portraitActions?: PortraitActions;
}

/* las medidas cambian cuando terminan de cargar las tipografías */
const fontsTick = signal(0);
if (typeof document !== 'undefined') onFontsReady(() => { fontsTick.value++; });

const px = (n: number) => `${n}px`;
const rect = (r: { x: number; y: number; w: number; h: number }) => ({ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });
/** Casillas: la marca ocupa la casilla. */
const markRect = (r: { x: number; y: number; w: number; h: number }) => ({ ...rect(r), fontSize: px(Math.max(6, Math.min(r.w, r.h) * 0.85)) });
const JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' } as const;

export function SheetPage(props: SheetProps) {
  // los campos de fórmula se calculan aquí (no se guardan en la ficha)
  const p = { ...props, values: withFormulas(props.fields, props.values) };
  const { page, scale } = p;
  return (
    <div class={`sheet-page ${p.scope} sheet-${p.mode}`} style={{ width: px(page.width * scale), height: px(page.height * scale) }}>
      <div class="sheet-inner" style={{ width: px(page.width), height: px(page.height), transform: `scale(${scale})` }}>
        {p.image && <img class="sheet-bg" src={p.image} alt="" draggable={false} />}
        {page.zones.map(z => {
          const field = fieldOf(p.fields, z.field);
          if (!field) return null;
          if (p.mode === 'print' && !z.printable) return null;
          return <ZoneView key={z.id} z={z} field={field} {...p} />;
        })}
      </div>
    </div>
  );
}

type ZoneProps = SheetProps & { z: Zone; field: FieldDef };

function ZoneView(p: ZoneProps) {
  const { z, field } = p;
  const editable = p.mode === 'edit' && field.kind !== 'formula' && !!p.canEdit?.(field.key) && !!p.onChange;
  const cls = `z z-${z.kind}${z.printable ? '' : ' z-np'}${editable ? ' z-ed' : ''}`;
  const title = `${field.label}${field.kind === 'formula' ? ` = ${field.formula ?? ''}` : ''}${z.printable ? '' : ' (no se imprime)'}`;
  const value = p.values[field.key];
  const set = (v: FieldValue) => p.onChange?.(field.key, v);

  switch (z.kind) {
    case 'check':
    case 'dot': {
      const on = asBool(value);
      const mark = on ? (z.kind === 'dot' ? '●' : '✕') : '';
      return editable
        ? <button type="button" class={`${cls}${on ? ' on' : ''}`} style={markRect(z)} title={title} aria-label={field.label} aria-pressed={on} onClick={() => set(!on)}>{mark}</button>
        : <div class={cls} style={markRect(z)} title={title}>{mark}</div>;
    }
    case 'longText':
      return <LongText {...p} cls={cls} title={title} editable={editable} text={asText(value)} />;
    case 'steps':
      return <Steps {...p} cls={cls} title={title} editable={editable} text={asText(value)} set={set} />;
    case 'portrait':
      return <PortraitZone {...p} cls={cls} title={title} editable={p.mode === 'edit' && !!p.portraitActions && !!p.canEdit?.(field.key)} />;
    case 'table':
      return <TableZone {...p} cls={cls} title={title} editable={editable} />;
    default: {
      // una línea; un campo de incrementos dibujado como texto muestra el total (solo lectura)
      if (field.kind === 'steps') {
        const t = stepsTotal(asText(value));
        return <Line z={z} cls={cls.replace(' z-ed', '')} title={`${title}: total`} text={t === null ? '' : String(t)} />;
      }
      const text = asText(value);
      // un texto largo de varias líneas dibujado en una línea: solo se ve la primera (se edita donde se vea entero)
      return editable && !text.includes('\n')
        ? <LineInput z={z} cls={cls} title={title} text={text} label={field.label}
            numeric={field.kind === 'number'} onInput={set} />
        : <Line z={z} cls={cls} title={title} text={text.split('\n')[0]!} />;
    }
  }
}

/* ---------- una línea ---------- */
function Line({ z, cls, title, text }: { z: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'fontSize' | 'align'>; cls: string; title: string; text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const base = autoFontSize(z);
  const tick = fontsTick.value;
  useLayoutEffect(() => { if (ref.current) fitLine(ref.current, base, text); }, [text, base, z.w, tick]);
  return <div ref={ref} class={`${cls} z-line`} style={{ ...rect(z), justifyContent: JUSTIFY[alignOf(z)] }} title={title}>{text}</div>;
}

function LineInput({ z, cls, title, text, label, placeholder, numeric, onInput }: {
  z: Pick<Zone, 'x' | 'y' | 'w' | 'h' | 'fontSize' | 'align'>; cls: string; title: string; text: string; label: string; placeholder?: string;
  numeric?: boolean; onInput: (v: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const base = autoFontSize(z);
  const tick = fontsTick.value;
  useLayoutEffect(() => { if (ref.current) fitLine(ref.current, base, text); }, [text, base, z.w, tick]);
  return (
    <input ref={ref} class={`${cls} z-line`} style={{ ...rect(z), textAlign: alignOf(z) }} title={title} aria-label={label}
      value={text} placeholder={placeholder} inputMode={numeric ? 'decimal' : undefined} autocomplete="off" spellcheck={false}
      onInput={e => onInput((e.currentTarget as HTMLInputElement).value)} />
  );
}

/* ---------- texto largo (Markdown) ---------- */
function LongText(p: ZoneProps & { cls: string; title: string; editable: boolean; text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const base = p.z.fontSize ?? p.baseSize;
  const tick = fontsTick.value;
  useLayoutEffect(() => { if (ref.current) fitBox(ref.current, base); }, [p.text, base, p.z.w, p.z.h, tick, p.scope]);
  const html = renderMarkdown(p.text);
  const style = { ...rect(p.z), textAlign: alignOf(p.z) };
  if (p.editable && p.onEditText) {
    return (
      <div ref={ref} class={`${p.cls} md${p.text.trim() ? '' : ' empty'}`} style={style} title={`${p.title} (pulsa para escribir)`}
        role="button" tabIndex={0} aria-label={p.field.label} data-ph={p.field.label}
        onClick={() => p.onEditText!(p.field)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onEditText!(p.field); } }}
        dangerouslySetInnerHTML={{ __html: html }} />
    );
  }
  return <div ref={ref} class={`${p.cls} md`} style={style} title={p.title} dangerouslySetInnerHTML={{ __html: html }} />;
}

/* ---------- inicial e incrementos ---------- */
function Steps(p: ZoneProps & { cls: string; title: string; editable: boolean; text: string; set: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement & HTMLDivElement>(null);
  const tick = fontsTick.value;
  const base = p.z.fontSize ?? 13;
  useLayoutEffect(() => { if (ref.current) fitBox(ref.current, base, 6); }, [p.text, base, p.z.h, tick]);
  const total = stepsTotal(p.text);
  const title = `${p.title}: valor inicial y sus incrementos, uno por línea${total === null ? '' : `\nTotal: ${total}`}`;
  const style = { ...rect(p.z), textAlign: alignOf(p.z) };
  return p.editable
    ? <textarea ref={ref} class={p.cls} style={style} title={title} aria-label={p.field.label} value={p.text} wrap="off" spellcheck={false}
        onInput={e => p.set((e.currentTarget as HTMLTextAreaElement).value)} />
    : <div ref={ref} class={p.cls} style={style} title={title}>{p.text}</div>;
}

/* ---------- retrato ---------- */
const sizes = new Map<string, { w: number; h: number }>();
function naturalSize(src: string): Promise<{ w: number; h: number }> {
  const c = sizes.get(src);
  if (c) return Promise.resolve(c);
  return new Promise(res => {
    const i = new Image();
    i.onload = () => { const s = { w: i.naturalWidth, h: i.naturalHeight }; sizes.set(src, s); res(s); };
    i.onerror = () => res({ w: 1, h: 1 });
    i.src = src;
  });
}

const ALIGN_X: { v: number; icon: IconName; label: string }[] = [
  { v: 0, icon: 'alignLeft', label: 'Alinear a la izquierda' },
  { v: 50, icon: 'alignCenterH', label: 'Centrar en horizontal' },
  { v: 100, icon: 'alignRight', label: 'Alinear a la derecha' },
];
const ALIGN_Y: { v: number; icon: IconName; label: string }[] = [
  { v: 0, icon: 'alignTop', label: 'Alinear arriba' },
  { v: 50, icon: 'alignMiddle', label: 'Centrar en vertical' },
  { v: 100, icon: 'alignBottom', label: 'Alinear abajo' },
];

function PortraitZone(p: ZoneProps & { cls: string; title: string; editable: boolean }) {
  const pr = p.portrait;
  const a = p.portraitActions;
  const cover = pr?.fit !== 'contain';
  const x = pr?.x ?? 50, y = pr?.y ?? 50;
  const style = {
    ...rect(p.z),
    backgroundImage: pr?.image ? `url("${pr.image}")` : undefined,
    backgroundSize: cover ? 'cover' : 'contain',
    backgroundPosition: `${x}% ${y}%`,
    backgroundRepeat: 'no-repeat', // una sola vez aunque sobre sitio (vista entera)
  };
  if (!p.editable || !a) return <div class={p.cls} style={style} title={p.title} />;

  // arrastrar para encuadrar (en modo "rellenar"): lo que sobra de la imagen se desplaza con el puntero
  const onPointerDown = async (e: PointerEvent) => {
    if (!pr?.image || !cover || (e.target as HTMLElement).closest('button')) return;
    const el = e.currentTarget as HTMLElement;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const n = await naturalSize(pr.image);
    const k = Math.max(r.width / n.w, r.height / n.h);
    const ox = n.w * k - r.width;
    const oy = n.h * k - r.height;
    const x0 = pr.x ?? 50, y0 = pr.y ?? 50, px0 = e.clientX, py0 = e.clientY;
    let last = { x: x0, y: y0 };
    const cl = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
    const move = (ev: PointerEvent) => {
      last = { x: ox > 0.5 ? cl(x0 - (ev.clientX - px0) / ox * 100) : 50, y: oy > 0.5 ? cl(y0 - (ev.clientY - py0) / oy * 100) : 50 };
      el.style.backgroundPosition = `${last.x}% ${last.y}%`;
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (last.x !== x0 || last.y !== y0) a.set(last);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  return (
    <div class={`${p.cls} z-portrait-ed${pr?.image ? (cover ? ' can-pan' : '') : ' empty'}`} style={style} title={p.title}
      onPointerDown={onPointerDown}
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault();
        const f = [...(e.dataTransfer?.files ?? [])].find(x => x.type.startsWith('image/'));
        if (f) a.drop(f);
      }}>
      {!pr?.image && <button type="button" class="z-portrait-empty" onClick={a.load}>Pulsa o arrastra aquí una imagen</button>}
      {pr?.image && (
        <div class="z-portrait-ctrl">
          <div class="z-portrait-row">
            {ALIGN_X.map(o => (
              <button key={o.icon} type="button" class={`z-portrait-ico${x === o.v ? ' on' : ''}`} title={o.label} aria-label={o.label}
                aria-pressed={x === o.v} onClick={() => a.set({ x: o.v })}><Icon name={o.icon} size={18} /></button>
            ))}
            <span class="z-portrait-sep" />
            {ALIGN_Y.map(o => (
              <button key={o.icon} type="button" class={`z-portrait-ico${y === o.v ? ' on' : ''}`} title={o.label} aria-label={o.label}
                aria-pressed={y === o.v} onClick={() => a.set({ y: o.v })}><Icon name={o.icon} size={18} /></button>
            ))}
          </div>
          <div class="z-portrait-row">
            <button type="button" onClick={a.load}>Cambiar</button>
            <button type="button" onClick={() => a.set({ fit: cover ? 'contain' : 'cover' })}>{cover ? 'Ver entera' : 'Rellenar'}</button>
            <button type="button" onClick={a.remove}>Quitar</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- tablas ---------- */
function TableZone(p: ZoneProps & { cls: string; title: string; editable: boolean }) {
  const rows = asRows(p.values[p.field.key]);
  const cells = tableCells(p.z, p.field);
  const fs = p.z.fontSize;
  const setC = (c: Cell, v: string | boolean) => p.onChange?.(p.field.key, setCell(rows, c.row, c.column.key, v));
  return (
    <>
      {p.mode === 'edit' && <div class={`${p.cls} z-table-frame`} style={rect(p.z)} title={p.title} />}
      {cells.map(c => {
        const v = rows[c.row]?.[c.column.key];
        const key = `${p.z.id}-${c.row}-${c.column.key}`;
        const r = { x: c.x + 1, y: c.y + 1, w: Math.max(2, c.w - 2), h: Math.max(2, c.h - 2), fontSize: fs, align: c.column.kind === 'text' ? p.z.align : 'center' as const };
        const cls = `z z-cell z-${c.column.kind === 'number' ? 'text' : c.column.kind}${p.z.printable ? '' : ' z-np'}${p.editable ? ' z-ed' : ''}`;
        const label = `${p.field.label}: ${c.column.label} (fila ${c.row + 1})`;
        if (c.column.kind === 'check' || c.column.kind === 'dot') {
          const on = v === true;
          const mark = on ? (c.column.kind === 'dot' ? '●' : '✕') : '';
          return p.editable
            ? <button key={key} type="button" class={`${cls}${on ? ' on' : ''}`} style={markRect(r)} title={label} aria-label={label} aria-pressed={on} onClick={() => setC(c, !on)}>{mark}</button>
            : <div key={key} class={cls} style={markRect(r)} title={label}>{mark}</div>;
        }
        const text = typeof v === 'string' ? v : '';
        return p.editable
          ? <LineInput key={key} z={r} cls={cls} title={label} text={text} label={label} numeric={c.column.kind === 'number'} onInput={t => setC(c, t)} />
          : <Line key={key} z={r} cls={cls} title={label} text={text} />;
      })}
    </>
  );
}
