/* Layouts: papel, páginas y zonas de datos (docs/03-modelo-datos.md). */
import type { Align, FieldDef, FieldKind, Layout, LayoutPage, Paper, TableColumn, Zone, ZoneColumn } from './types';
import { zoneKindsFor } from './fields';

/** Tamaños de papel en mm (en vertical). */
export const PAPERS: Record<Paper, { label: string; w: number; h: number }> = {
  A4: { label: 'A4', w: 210, h: 297 },
  A3: { label: 'A3', w: 297, h: 420 },
  Letter: { label: 'Carta (Letter)', w: 215.9, h: 279.4 },
};
export const paperOf = (l: Pick<Layout, 'paper'>): Paper => (l.paper in PAPERS ? l.paper : 'A4');

export type Orientation = 'portrait' | 'landscape';
export const orientationOf = (p: Pick<LayoutPage, 'width' | 'height'>): Orientation => (p.width > p.height ? 'landscape' : 'portrait');
export const ORIENTATION_LABEL: Record<Orientation, string> = { portrait: 'vertical', landscape: 'horizontal' };

/** Tamaño en mm de una página impresa: [ancho, alto]. */
export function paperMM(paper: Paper, page: Pick<LayoutPage, 'width' | 'height'>): [number, number] {
  const p = PAPERS[paper] ?? PAPERS.A4;
  return orientationOf(page) === 'landscape' ? [p.h, p.w] : [p.w, p.h];
}

/** Página sin imagen: 1000 px de ancho (o de alto, en horizontal) con la proporción del papel. */
export function blankPageSize(paper: Paper, orientation: Orientation): { width: number; height: number } {
  const p = PAPERS[paper] ?? PAPERS.A4;
  const long = Math.round(1000 * p.h / p.w);
  return orientation === 'portrait' ? { width: 1000, height: long } : { width: long, height: 1000 };
}

/** Id corto y único (para páginas y zonas). */
export function shortId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Tamaño mínimo de una zona (px). */
export const MIN_ZONE = 4;

/** Ajusta una zona para que quede dentro de la página, con tamaño mínimo y en px enteros (D63). */
export function fitInPage(z: Pick<Zone, 'x' | 'y' | 'w' | 'h'>, page: Pick<LayoutPage, 'width' | 'height'>) {
  const w = Math.round(clamp(z.w, MIN_ZONE, page.width));
  const h = Math.round(clamp(z.h, MIN_ZONE, page.height));
  return { x: Math.round(clamp(z.x, 0, page.width - w)), y: Math.round(clamp(z.y, 0, page.height - h)), w, h };
}

/** Rectángulo en px enteros redondeando sus bordes (así dos zonas que se tocaban se siguen tocando). */
export function roundRect(z: Pick<Zone, 'x' | 'y' | 'w' | 'h'>): Pick<Zone, 'x' | 'y' | 'w' | 'h'> {
  const x = Math.round(z.x), y = Math.round(z.y);
  return { x, y, w: Math.max(1, Math.round(z.x + z.w) - x), h: Math.max(1, Math.round(z.y + z.h) - y) };
}

const isInt = (v: number) => Number.isInteger(v);
/** ¿Tiene el layout alguna página o zona con posición o tamaño con decimales? */
export const layoutNeedsRounding = (l: Pick<Layout, 'pages'>) =>
  (l.pages ?? []).some(p => !isInt(p.width) || !isInt(p.height) || p.zones.some(z => ![z.x, z.y, z.w, z.h].every(isInt)));

/** Páginas con posiciones y tamaños en px enteros (para pasar los layouts antiguos, D63). */
export function roundLayoutPages(pages: LayoutPage[]): LayoutPage[] {
  return pages.map(p => ({
    ...p, width: Math.round(p.width), height: Math.round(p.height),
    zones: p.zones.map(z => ({ ...z, ...roundRect(z) })),
  }));
}

/** Zona nueva en un rectángulo; si se indica el campo, toma su tipo y valores por defecto. */
export function newZone(rect: Pick<Zone, 'x' | 'y' | 'w' | 'h'>, page: LayoutPage, field?: FieldDef): Zone {
  const z: Zone = { id: shortId('z', page.zones.map(x => x.id)), field: '', kind: 'text', printable: true, ...fitInPage(rect, page) };
  return field ? assignField(z, field) : z;
}

/** Asigna un campo a una zona (cambia el tipo si el actual no vale para ese campo). */
export function assignField(z: Zone, field: FieldDef): Zone {
  const kinds = zoneKindsFor(field.kind);
  const out: Zone = { ...z, field: field.key, kind: kinds.includes(z.kind) && z.field ? z.kind : kinds[0]! };
  if (field.defaults?.fontSize && !z.fontSize) out.fontSize = field.defaults.fontSize;
  if (field.defaults?.align && !z.align) out.align = field.defaults.align;
  if (out.kind !== 'table') { delete out.rows; delete out.columns; }
  return out;
}

/** Al cambiar la imagen de una página por otra de distinto tamaño, las zonas se reescalan. */
export function rescalePage(page: LayoutPage, width: number, height: number): LayoutPage {
  const sx = width / page.width;
  const sy = height / page.height;
  if (Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) return { ...page, width, height };
  return {
    ...page, width, height,
    zones: page.zones.map(z => ({ ...z, ...roundRect({ x: z.x * sx, y: z.y * sy, w: z.w * sx, h: z.h * sy }) })),
  };
}

/** Tamaño de letra de una línea de texto si la zona no lo fija: según su alto. */
export const autoFontSize = (z: Pick<Zone, 'h' | 'fontSize'>) => z.fontSize ?? Math.min(Math.round(z.h * 0.68), 32);
export const alignOf = (z: Pick<Zone, 'align'>): Align => z.align ?? 'left';

/* ---------- tablas ---------- */

/** Filas de una zona de tabla. */
export const tableRows = (z: Zone, field: FieldDef) => Math.max(1, Math.round(z.rows ?? field.table?.rows ?? 1));

/** Columnas que muestra una zona de tabla, con su definición (las que ya no existen se ignoran). */
export function tableColumns(z: Zone, field: FieldDef): (TableColumn & { zoneWidth: number })[] {
  const defs = field.table?.columns ?? [];
  const chosen: ZoneColumn[] = z.columns?.length ? z.columns : defs.map(c => ({ key: c.key, width: c.width }));
  return chosen.flatMap(c => {
    const d = defs.find(x => x.key === c.key);
    return d ? [{ ...d, zoneWidth: c.width > 0 ? c.width : d.width }] : [];
  });
}

export interface Cell {
  row: number;
  column: TableColumn;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Celdas de una zona de tabla, en coordenadas de la página. */
export function tableCells(z: Zone, field: FieldDef): Cell[] {
  const cols = tableColumns(z, field);
  const total = cols.reduce((a, c) => a + c.zoneWidth, 0) || 1;
  const rows = tableRows(z, field);
  const step = z.h / rows;
  const out: Cell[] = [];
  for (let r = 0; r < rows; r++) {
    let x = z.x;
    for (const c of cols) {
      const w = c.zoneWidth / total * z.w;
      out.push({ row: r, column: c, x, y: z.y + r * step, w, h: step });
      x += w;
    }
  }
  return out;
}

/** Mueve la separación entre las columnas j y j+1 de una zona de tabla `dx` px. */
export function dragDivider(z: Zone, field: FieldDef, j: number, dx: number): ZoneColumn[] {
  const cols = tableColumns(z, field).map(c => ({ key: c.key, width: c.zoneWidth }));
  const a = cols[j];
  const b = cols[j + 1];
  if (!a || !b) return cols;
  const total = cols.reduce((s, c) => s + c.width, 0);
  const px = (w: number) => w / total * z.w;
  const pair = px(a.width) + px(b.width);
  const left = clamp(px(a.width) + dx, 4, pair - 4);
  a.width = +(left / z.w * total).toFixed(4);
  b.width = +((pair - left) / z.w * total).toFixed(4);
  return cols;
}

/* ---------- colores de las zonas en el editor (D63) ---------- */

/**
 * Color de una zona en el editor. Prioridad: seleccionada (rojo) > no imprimible (gris)
 * > de partida (azul, reservado para los campos de partida, docs/06-fases.md) > editable por el jugador (verde) > normal (amarillo).
 */
export type ZoneTone = 'selected' | 'hidden' | 'campaign' | 'player' | 'normal';
export function zoneTone(z: Pick<Zone, 'printable'>, field: Pick<FieldDef, 'playerEditable'> | null, selected: boolean): ZoneTone {
  if (selected) return 'selected';
  if (!z.printable) return 'hidden';
  return field?.playerEditable ? 'player' : 'normal';
}
/** El borde conserva el color del tipo de campo (aunque esté seleccionada o no se imprima); rojo si el campo no existe. */
export function zoneBorderTone(field: Pick<FieldDef, 'playerEditable'> | null): 'missing' | 'player' | 'normal' {
  if (!field) return 'missing';
  return field.playerEditable ? 'player' : 'normal';
}

/* ---------- consultas ---------- */

export const fieldOf = (fields: FieldDef[], key: string) => fields.find(f => f.key === key) ?? null;

/** Zonas de un layout que apuntan a campos que ya no existen en el juego. */
export function orphanZones(layout: Layout, fields: FieldDef[]): Zone[] {
  const keys = new Set(fields.map(f => f.key));
  return layout.pages.flatMap(p => p.zones.filter(z => z.field && !keys.has(z.field)));
}

/** Campos del juego que no aparecen en ninguna página del layout. */
export function unplacedFields(layout: Layout, fields: FieldDef[]): FieldDef[] {
  const used = new Set(layout.pages.flatMap(p => p.zones.map(z => z.field)));
  return fields.filter(f => !used.has(f.key));
}

/** Las zonas de un tipo que se pueden dibujar para el campo (en orden de preferencia). */
export const zoneKinds = (field: FieldDef | null): FieldKind[] => (field ? zoneKindsFor(field.kind) : ['text']);

export const imageKey = (layoutId: string, pageId: string) => `${layoutId}__${pageId}`;
