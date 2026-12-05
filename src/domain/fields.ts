/* Campos de ficha de un juego: tipos, creación (también en bloque) y reglas. */
import type { ColumnKind, FieldDef, FieldKind, Game, TableColumn } from './types';
import { normalize, slugify, uniqueKey } from './text';
import { formulaError } from './formula';

export const FIELD_KINDS: { kind: FieldKind; label: string; help: string }[] = [
  { kind: 'text', label: 'Texto', help: 'Una línea: nombre, descriptor…' },
  { kind: 'longText', label: 'Texto largo', help: 'Varias líneas con formato (Markdown): habilidades, equipo, notas…' },
  { kind: 'number', label: 'Número', help: 'Una cifra: nivel, puntos, reserva…' },
  { kind: 'check', label: 'Casilla ✕', help: 'Marcada o no' },
  { kind: 'dot', label: 'Casilla ●', help: 'Círculo relleno o vacío' },
  { kind: 'steps', label: 'Inicial e incrementos', help: 'Lista de valores (10, +4, +7); se suman' },
  { kind: 'portrait', label: 'Retrato', help: 'Imagen del personaje' },
  { kind: 'table', label: 'Tabla', help: 'Filas y columnas: habilidades, ataques…' },
  { kind: 'formula', label: 'Fórmula', help: 'Se calcula solo con otros campos, p. ej. abajo({fuerza} / 2); nadie lo escribe' },
];
export const COLUMN_KINDS: { kind: ColumnKind; label: string }[] = [
  { kind: 'text', label: 'Texto' },
  { kind: 'number', label: 'Número' },
  { kind: 'check', label: 'Casilla ✕' },
  { kind: 'dot', label: 'Casilla ●' },
];
export const kindLabel = (k: FieldKind) => FIELD_KINDS.find(x => x.kind === k)?.label ?? k;

/** Cómo se puede dibujar cada tipo de campo en una zona de layout. */
export function zoneKindsFor(kind: FieldKind): FieldKind[] {
  switch (kind) {
    case 'text': return ['text', 'longText'];
    case 'longText': return ['longText', 'text'];
    case 'number': return ['text'];
    case 'check': return ['check', 'dot'];
    case 'dot': return ['dot', 'check'];
    case 'steps': return ['steps', 'text'];
    case 'formula': return ['text'];
    default: return [kind];
  }
}

/** Nombres que se aceptan para el tipo en la creación en bloque ("Fuerza | número"). */
const KIND_ALIASES: Record<string, FieldKind> = {
  texto: 'text', text: 'text', linea: 'text',
  largo: 'longText', 'texto largo': 'longText', markdown: 'longText', md: 'longText', longtext: 'longText',
  numero: 'number', number: 'number', num: 'number',
  casilla: 'check', check: 'check', x: 'check',
  punto: 'dot', dot: 'dot', circulo: 'dot',
  pasos: 'steps', incrementos: 'steps', steps: 'steps', 'inicial e incrementos': 'steps',
  retrato: 'portrait', imagen: 'portrait', portrait: 'portrait',
  tabla: 'table', table: 'table',
  formula: 'formula', calculo: 'formula', calculado: 'formula',
};
export function parseKind(s: string): FieldKind | null {
  return KIND_ALIASES[normalize(s)] ?? null;
}

/** Tabla nueva: 10 filas con una columna de texto. */
export function defaultTable(): NonNullable<FieldDef['table']> {
  return { rows: 10, columns: [{ key: 'name', label: 'Nombre', kind: 'text', width: 1 }] };
}

/** Crea un campo con clave única dentro de `existing` (`formula`: solo para los campos de fórmula). */
export function newField(label: string, kind: FieldKind, group: string, existing: FieldDef[], formula = ''): FieldDef {
  const f: FieldDef = {
    key: uniqueKey(slugify(label), existing.map(x => x.key)),
    label: label.trim(),
    group: group.trim() || 'General',
    kind,
    playerEditable: false,
  };
  if (kind === 'table') f.table = defaultTable();
  if (kind === 'formula') f.formula = formula.trim();
  return f;
}

export interface BulkResult {
  fields: FieldDef[];
  /** Líneas que no se han entendido (con el motivo). */
  errors: { line: number; text: string; reason: string }[];
}

/**
 * Creación en bloque: una línea por campo, "Etiqueta", "Etiqueta | tipo" o "Etiqueta | fórmula | {clave} / 2".
 * Las líneas vacías se ignoran; el tipo por defecto es `defaultKind`.
 */
export function parseBulkFields(text: string, group: string, defaultKind: FieldKind, existing: FieldDef[]): BulkResult {
  const out: FieldDef[] = [];
  const errors: BulkResult['errors'] = [];
  const lines = new Map<string, { line: number; text: string }>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const [labelPart, kindPart, formulaPart = ''] = line.split('|').map(s => s.trim());
    if (!labelPart) { errors.push({ line: i + 1, text: line, reason: 'Falta el nombre' }); return; }
    let kind = defaultKind;
    if (kindPart) {
      const k = parseKind(kindPart);
      if (!k) { errors.push({ line: i + 1, text: line, reason: `Tipo desconocido: «${kindPart}»` }); return; }
      kind = k;
    }
    if (kind === 'formula' && !formulaPart) { errors.push({ line: i + 1, text: line, reason: 'Falta la fórmula: «Nombre | fórmula | {clave} / 2»' }); return; }
    const f = newField(labelPart, kind, group, [...existing, ...out], formulaPart);
    lines.set(f.key, { line: i + 1, text: line });
    out.push(f);
  });
  // las fórmulas pueden usar campos de la misma lista: se comprueban al final
  const all = [...existing, ...out];
  for (const f of out) {
    const err = f.kind === 'formula' ? formulaError(f.formula ?? '', f.key, all) : null;
    if (err) errors.push({ ...lines.get(f.key)!, reason: err });
  }
  errors.sort((a, b) => a.line - b.line);
  return { fields: out, errors };
}

/** Claves de los campos que el jugador puede modificar (copia que usan las reglas de seguridad). */
export function playerEditableKeys(fields: FieldDef[]): string[] {
  return fields.filter(f => f.playerEditable && f.kind !== 'formula').map(f => f.key);
}

/** Cambio de campos de un juego: devuelve el parche con la copia de claves editables al día. */
export function fieldsPatch(fields: FieldDef[]): Pick<Game, 'fields' | 'playerEditableKeys'> {
  return { fields, playerEditableKeys: playerEditableKeys(fields) };
}

/** Grupos en el orden en que aparecen sus campos. */
export function groupsOf(fields: FieldDef[]): string[] {
  return [...new Set(fields.map(f => f.group))];
}

/** Renombra un grupo en todos sus campos. */
export function renameGroup(fields: FieldDef[], from: string, to: string): FieldDef[] {
  const name = to.trim();
  if (!name || name === from) return fields;
  return fields.map(f => (f.group === from ? { ...f, group: name } : f));
}

/** Mueve un campo una posición arriba o abajo dentro de su grupo. */
export function moveField(fields: FieldDef[], key: string, dir: -1 | 1): FieldDef[] {
  const i = fields.findIndex(f => f.key === key);
  const f = fields[i];
  if (!f) return fields;
  let j = i + dir;
  while (j >= 0 && j < fields.length && fields[j]!.group !== f.group) j += dir;
  if (j < 0 || j >= fields.length) return fields;
  const out = fields.slice();
  out[i] = out[j]!;
  out[j] = f;
  return out;
}

/** Mueve un grupo entero (todos sus campos) antes o después del grupo vecino. */
export function moveGroup(fields: FieldDef[], group: string, dir: -1 | 1): FieldDef[] {
  const order = groupsOf(fields);
  const i = order.indexOf(group);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return fields;
  [order[i], order[j]] = [order[j]!, order[i]!];
  return order.flatMap(g => fields.filter(f => f.group === g));
}

/** Añade una columna a una tabla con clave única. */
export function newColumn(label: string, kind: ColumnKind, columns: TableColumn[]): TableColumn {
  return { key: uniqueKey(slugify(label), columns.map(c => c.key)), label: label.trim(), kind, width: kind === 'text' || kind === 'number' ? 1 : 0.15 };
}
