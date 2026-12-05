/* Campos de fórmula: se calculan con los valores de otros campos de la ficha y no se guardan.
 *
 * Lenguaje (pequeño y seguro, sin eval):
 *  - números (12, 1.5), referencias a otros campos por su clave entre llaves: {fuerza}
 *  - + − * / (también × y ÷), paréntesis y signo menos
 *  - funciones: abajo(x), arriba(x), redondear(x), abs(x), min(a; b; …), max(a; b; …)
 *    (los argumentos se separan con ; o con ,; también valen floor, ceil y round)
 * Si falta algún valor (campo vacío o que no es un número) o se divide entre cero, el resultado queda vacío. */
import type { FieldDef, FieldValue } from './types';
import { stepsTotal } from './characters';
import { normalize } from './text';

type Node =
  | { t: 'num'; v: number }
  | { t: 'ref'; key: string }
  | { t: 'neg'; a: Node }
  | { t: 'op'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { t: 'fn'; name: FnName; args: Node[] };

type FnName = 'floor' | 'ceil' | 'round' | 'abs' | 'min' | 'max';
const FUNCTIONS: Record<string, FnName> = {
  abajo: 'floor', floor: 'floor', arriba: 'ceil', ceil: 'ceil', redondear: 'round', round: 'round',
  abs: 'abs', min: 'min', minimo: 'min', max: 'max', maximo: 'max',
};
const ONE_ARG: FnName[] = ['floor', 'ceil', 'round', 'abs'];

/** Nombres de las funciones para la ayuda. */
export const FORMULA_HELP = 'Usa las claves de otros campos entre llaves y + − * / ( ). Funciones: abajo(x), arriba(x), redondear(x), min(a; b), max(a; b). Ejemplo: abajo({fuerza} / 2)';

class FormulaError extends Error {}

type Tok = { t: 'num'; v: number } | { t: 'ref'; key: string } | { t: 'name'; v: string } | { t: 'sym'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
      if (!m) throw new FormulaError('Hay un punto suelto');
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (ch === '{') {
      const end = src.indexOf('}', i);
      if (end < 0) throw new FormulaError('Falta cerrar una llave }');
      const key = src.slice(i + 1, end).trim();
      if (!key) throw new FormulaError('Hay unas llaves {} sin clave dentro');
      out.push({ t: 'ref', key });
      i = end + 1;
      continue;
    }
    if (/[\p{L}_]/u.test(ch)) {
      const m = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(i))!;
      out.push({ t: 'name', v: m[0] });
      i += m[0].length;
      continue;
    }
    const sym = ch === '×' ? '*' : ch === '÷' ? '/' : ch === '−' ? '-' : ch === ';' ? ',' : ch;
    if (!'+-*/(),'.includes(sym)) throw new FormulaError(`Símbolo no válido: «${ch}»`);
    out.push({ t: 'sym', v: sym });
    i++;
  }
  return out;
}

function parse(src: string): Node {
  const toks = tokenize(src);
  if (!toks.length) throw new FormulaError('La fórmula está vacía');
  let i = 0;
  const peek = () => toks[i];
  const isSym = (v: string) => { const t = peek(); return t?.t === 'sym' && t.v === v; };
  const expect = (v: string, msg: string) => { if (!isSym(v)) throw new FormulaError(msg); i++; };

  const expr = (): Node => {
    let a = term();
    while (isSym('+') || isSym('-')) {
      const op = (toks[i++] as { v: '+' | '-' }).v;
      a = { t: 'op', op, a, b: term() };
    }
    return a;
  };
  const term = (): Node => {
    let a = unary();
    while (isSym('*') || isSym('/')) {
      const op = (toks[i++] as { v: '*' | '/' }).v;
      a = { t: 'op', op, a, b: unary() };
    }
    return a;
  };
  const unary = (): Node => {
    if (isSym('-')) { i++; return { t: 'neg', a: unary() }; }
    if (isSym('+')) { i++; return unary(); }
    return atom();
  };
  const atom = (): Node => {
    const t = peek();
    if (!t) throw new FormulaError('La fórmula está incompleta');
    i++;
    if (t.t === 'num') return { t: 'num', v: t.v };
    if (t.t === 'ref') return { t: 'ref', key: t.key };
    if (t.t === 'name') {
      const name = FUNCTIONS[normalize(t.v)];
      if (!name) throw new FormulaError(`Función desconocida: «${t.v}» (¿falta poner la clave entre llaves?)`);
      expect('(', `Después de «${t.v}» van paréntesis: ${t.v}(…)`);
      const args: Node[] = [];
      if (!isSym(')')) {
        args.push(expr());
        while (isSym(',')) { i++; args.push(expr()); }
      }
      expect(')', 'Falta cerrar un paréntesis');
      if (ONE_ARG.includes(name) ? args.length !== 1 : args.length < 1) {
        throw new FormulaError(`«${t.v}» necesita ${ONE_ARG.includes(name) ? 'un valor' : 'al menos un valor'}`);
      }
      return { t: 'fn', name, args };
    }
    if (t.v === '(') {
      const e = expr();
      expect(')', 'Falta cerrar un paréntesis');
      return e;
    }
    throw new FormulaError(t.v === ')' ? 'Sobra un paréntesis de cierre' : `Falta un valor antes de «${t.v}»`);
  };

  const node = expr();
  const rest = peek();
  if (rest) throw new FormulaError(rest.t === 'sym' && rest.v === ')' ? 'Sobra un paréntesis de cierre' : 'Falta un operador entre dos valores');
  return node;
}

/* las fórmulas se repiten mucho (una por campo y por ficha): se analizan una sola vez */
const cache = new Map<string, Node | FormulaError>();
function parsed(src: string): Node {
  let n = cache.get(src);
  if (!n) {
    try { n = parse(src); } catch (e) { n = e instanceof FormulaError ? e : new FormulaError(String(e)); }
    cache.set(src, n);
  }
  if (n instanceof FormulaError) throw n;
  return n;
}

function refs(n: Node, out: Set<string> = new Set()): Set<string> {
  switch (n.t) {
    case 'ref': out.add(n.key); break;
    case 'neg': refs(n.a, out); break;
    case 'op': refs(n.a, out); refs(n.b, out); break;
    case 'fn': n.args.forEach(a => refs(a, out)); break;
    default: break;
  }
  return out;
}

/** Claves a las que se refiere una fórmula (vacío si está mal escrita). */
export function formulaRefs(src: string): string[] {
  try { return [...refs(parsed(src))]; } catch { return []; }
}

const NUMERIC: FieldDef['kind'][] = ['number', 'text', 'steps', 'check', 'dot', 'formula'];

/** Comprueba la fórmula de un campo: null si es correcta o el motivo si no. */
export function formulaError(src: string, key: string, fields: FieldDef[]): string | null {
  let node: Node;
  try { node = parsed(src); } catch (e) { return (e as Error).message; }
  const byKey = new Map(fields.map(f => [f.key, f]));
  for (const k of refs(node)) {
    if (k === key) return 'La fórmula no puede usar su propio campo';
    const f = byKey.get(k);
    if (!f) return `No hay ningún campo con la clave «${k}»`;
    if (!NUMERIC.includes(f.kind)) return `«${f.label}» no es un número (es ${f.kind === 'table' ? 'una tabla' : f.kind === 'portrait' ? 'un retrato' : 'un texto largo'})`;
  }
  // sin círculos: la fórmula no puede depender de sí misma, ni directa ni indirectamente
  const seen = new Set<string>();
  const stack = [...refs(node)];
  while (stack.length) {
    const k = stack.pop()!;
    if (k === key) return 'La fórmula depende de sí misma (directa o indirectamente)';
    if (seen.has(k)) continue;
    seen.add(k);
    const f = byKey.get(k);
    if (f?.kind === 'formula' && f.formula) stack.push(...formulaRefs(f.formula));
  }
  return null;
}

/** Número de un valor guardado (admite coma decimal); null si está vacío o no es un número. */
function toNumber(f: FieldDef, v: FieldValue | undefined): number | null {
  if (f.kind === 'check' || f.kind === 'dot') return v === true ? 1 : 0;
  if (typeof v !== 'string') return null;
  if (f.kind === 'steps') return stepsTotal(v);
  const s = v.trim().replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Number(s);
}

function evaluate(n: Node, get: (key: string) => number | null): number | null {
  switch (n.t) {
    case 'num': return n.v;
    case 'ref': return get(n.key);
    case 'neg': { const a = evaluate(n.a, get); return a === null ? null : -a; }
    case 'op': {
      const a = evaluate(n.a, get), b = evaluate(n.b, get);
      if (a === null || b === null) return null;
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        default: return b === 0 ? null : a / b;
      }
    }
    case 'fn': {
      const xs = n.args.map(a => evaluate(a, get));
      if (xs.some(x => x === null)) return null;
      const v = xs as number[];
      switch (n.name) {
        case 'floor': return Math.floor(v[0]! + 1e-9);
        case 'ceil': return Math.ceil(v[0]! - 1e-9);
        case 'round': return Math.round(v[0]!);
        case 'abs': return Math.abs(v[0]!);
        case 'min': return Math.min(...v);
        default: return Math.max(...v);
      }
    }
  }
}

/** Resultado para mostrar: entero tal cual; si no, con hasta dos decimales y coma. */
export function formatNumber(n: number): string {
  const r = Math.round(n * 100) / 100;
  return (Object.is(r, -0) ? 0 : r).toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: false });
}

/** Valores calculados de los campos de fórmula ('' si no se puede calcular). */
export function formulaValues(fields: FieldDef[], values: Record<string, FieldValue>): Record<string, string> {
  const byKey = new Map(fields.map(f => [f.key, f]));
  const memo = new Map<string, number | null>();
  const busy = new Set<string>();
  const get = (key: string): number | null => {
    const f = byKey.get(key);
    if (!f) return null;
    if (f.kind !== 'formula') return toNumber(f, values[key]);
    if (memo.has(key)) return memo.get(key)!;
    if (busy.has(key)) return null; // círculo: el editor de campos ya avisa
    busy.add(key);
    let r: number | null = null;
    try { r = f.formula ? evaluate(parsed(f.formula), get) : null; } catch { r = null; }
    busy.delete(key);
    if (r !== null && !Number.isFinite(r)) r = null;
    memo.set(key, r);
    return r;
  };
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (f.kind !== 'formula') continue;
    const r = get(f.key);
    out[f.key] = r === null ? '' : formatNumber(r);
  }
  return out;
}

/** Los valores de la ficha con los campos de fórmula ya calculados (para dibujarla o listarla). */
export function withFormulas(fields: FieldDef[], values: Record<string, FieldValue>): Record<string, FieldValue> {
  if (!fields.some(f => f.kind === 'formula')) return values;
  return { ...values, ...formulaValues(fields, values) };
}
