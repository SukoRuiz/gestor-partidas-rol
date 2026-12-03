/* Fichas de personaje: valores, estado, nombre y tablas. */
import type { CellValue, Character, CharacterStatus, FieldDef, FieldValue, Game, TableRow } from './types';
import { normalize } from './text';

export const STATUS: { id: CharacterStatus; label: string; tone?: 'ok' | 'muted' | 'danger' }[] = [
  { id: 'active', label: 'Activa', tone: 'ok' },
  { id: 'dead', label: 'Muerta', tone: 'danger' },
  { id: 'retired', label: 'Retirada', tone: 'muted' },
];
export const statusLabel = (s: CharacterStatus) => STATUS.find(x => x.id === s)?.label ?? s;

/** Campo que hace de nombre: el elegido en el juego o, si no, el primer texto llamado "nombre". */
export function nameField(game: Pick<Game, 'fields' | 'nameFieldKey'>): FieldDef | null {
  if (game.nameFieldKey) {
    const f = game.fields.find(x => x.key === game.nameFieldKey);
    if (f) return f;
  }
  return game.fields.find(f => (f.kind === 'text' || f.kind === 'longText') && /^(nombre|name)\b/.test(normalize(f.label))) ?? null;
}

export const asText = (v: FieldValue | undefined): string => (typeof v === 'string' ? v : '');
export const asBool = (v: FieldValue | undefined): boolean => v === true;
export const asRows = (v: FieldValue | undefined): TableRow[] => (Array.isArray(v) ? v : []);

/** "Inicial e incrementos": suma de los números de la lista ("10\n+4\n+7" → 21). null si no hay. */
export function stepsTotal(v: string): number | null {
  const nums = (v.match(/[-+]?\d+/g) ?? []).map(Number);
  return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
}

/** Cambia una celda de una tabla y devuelve la tabla nueva (con las filas que falten, vacías). */
export function setCell(rows: TableRow[], row: number, col: string, value: CellValue): TableRow[] {
  const out = rows.map(r => ({ ...r }));
  while (out.length <= row) out.push({});
  const r = out[row]!;
  if (value === '' || value === false) delete r[col];
  else r[col] = value;
  // sin filas vacías al final
  while (out.length && Object.keys(out[out.length - 1]!).length === 0) out.pop();
  return out;
}

/** Ficha nueva de un juego. */
export function newCharacter(game: Pick<Game, 'fields' | 'nameFieldKey'> & { id: string }, name: string, playerId = ''): Omit<Character, 'createdAt' | 'updatedAt' | 'updatedBy'> {
  const nf = nameField(game);
  const values: Character['values'] = {};
  if (nf && name) values[nf.key] = name;
  const c: Omit<Character, 'createdAt' | 'updatedAt' | 'updatedBy'> = { gameId: game.id, name, status: 'active', values };
  if (playerId) c.playerId = playerId;
  return c;
}

/**
 * Cambios a guardar al modificar el valor de un campo: el valor (como ruta "values.clave") y, si es
 * el campo nombre, también la copia en `name`.
 */
export function valuePatch(game: Pick<Game, 'fields' | 'nameFieldKey'>, key: string, value: FieldValue): Record<string, unknown> {
  const isEmpty = value === '' || value === false || (Array.isArray(value) && value.length === 0);
  const patch: Record<string, unknown> = { [`values.${key}`]: isEmpty ? undefined : value };
  if (nameField(game)?.key === key) patch.name = typeof value === 'string' ? value.trim() : '';
  return patch;
}

/** Texto para mostrar una ficha en listas. */
export const characterLabel = (c: Pick<Character, 'name'>) => c.name.trim() || 'Sin nombre';

/** Valores de ejemplo para ver un layout sin ficha: cada campo con algo que muestre cómo queda. */
export function sampleValues(fields: FieldDef[]): Character['values'] {
  const v: Character['values'] = {};
  for (const f of fields) {
    switch (f.kind) {
      case 'text': v[f.key] = f.label; break;
      case 'number': v[f.key] = '12'; break;
      case 'longText': v[f.key] = `**${f.label}**\n- Primer elemento de ejemplo\n- Segundo elemento, con *cursiva*`; break;
      case 'check': case 'dot': v[f.key] = true; break;
      case 'steps': v[f.key] = '10\n+2\n+3'; break;
      case 'table':
        v[f.key] = Array.from({ length: Math.min(3, f.table?.rows ?? 3) }, (_, i) =>
          Object.fromEntries((f.table?.columns ?? []).map(c => [c.key, c.kind === 'check' || c.kind === 'dot' ? i % 2 === 0 : c.kind === 'number' ? String(i + 1) : `${c.label} ${i + 1}`])));
        break;
      default: break;
    }
  }
  return v;
}
