import { describe, expect, it } from 'vitest';
import type { FieldDef } from './types';
import { formatNumber, formulaError, formulaRefs, formulaValues, withFormulas } from './formula';
import { parseBulkFields, playerEditableKeys } from './fields';

const f = (key: string, kind: FieldDef['kind'], formula?: string): FieldDef =>
  ({ key, label: key.toUpperCase(), group: 'G', kind, playerEditable: false, ...(formula !== undefined ? { formula } : {}) });

describe('fórmulas: cálculo', () => {
  const fields = [
    f('fue', 'number'), f('tam', 'number'), f('pasos', 'steps'), f('marca', 'check'), f('nombre', 'text'),
    f('mitad', 'formula', 'abajo({fue} / 2)'),
    f('quinta', 'formula', 'abajo({fue} / 5)'),
    f('suma', 'formula', '{fue} + {tam} * 2 - (1 + 1)'),
    f('dec', 'formula', '{fue} / 4'),
    f('cadena', 'formula', '{mitad} + 1'),
    f('minmax', 'formula', 'max(min({fue}; {tam}), 10)'),
    f('signos', 'formula', '-{fue} × 2 ÷ 4 − -3'),
    f('otros', 'formula', 'arriba({fue} / 4) + redondear(2.5) + abs(-1)'),
    f('mix', 'formula', '{pasos} + {marca}'),
    f('cero', 'formula', '{fue} / ({tam} - {tam})'),
  ];

  it('calcula con números, funciones y fórmulas encadenadas', () => {
    const v = formulaValues(fields, { fue: '65', tam: '50', pasos: '10\n+4', marca: true });
    expect(v).toEqual({
      mitad: '32', quinta: '13', suma: '163', dec: '16,25', cadena: '33', minmax: '50',
      signos: '-29,5', otros: '21', mix: '15', cero: '',
    });
  });

  it('acepta coma decimal y espacios en los valores', () => {
    expect(formulaValues([f('a', 'number'), f('x', 'formula', '{a} * 2')], { a: ' 1,5 ' })).toEqual({ x: '3' });
  });

  it('queda vacía si falta un valor o no es un número', () => {
    const v = formulaValues([f('a', 'number'), f('b', 'text'), f('x', 'formula', '{a} + 1'), f('y', 'formula', '{b} + 1')], { b: 'hola' });
    expect(v).toEqual({ x: '', y: '' });
  });

  it('no se cuelga con un círculo (queda vacía)', () => {
    const v = formulaValues([f('a', 'formula', '{b} + 1'), f('b', 'formula', '{a} + 1')], {});
    expect(v).toEqual({ a: '', b: '' });
  });

  it('withFormulas añade los calculados sin tocar el resto', () => {
    const values = { fue: '40' };
    expect(withFormulas([f('fue', 'number')], values)).toBe(values);
    expect(withFormulas([f('fue', 'number'), f('m', 'formula', '{fue}/2')], values)).toEqual({ fue: '40', m: '20' });
  });

  it('formatea con coma y sin -0', () => {
    expect(formatNumber(2)).toBe('2');
    expect(formatNumber(1 / 3)).toBe('0,33');
    expect(formatNumber(-0.001)).toBe('0');
    expect(formatNumber(12345)).toBe('12345');
  });
});

describe('fórmulas: comprobación', () => {
  const fields = [f('fue', 'number'), f('equipo', 'longText'), f('armas', 'table'), f('a', 'formula', '{b}'), f('b', 'formula', '{fue}')];
  const err = (src: string, key = 'x') => formulaError(src, key, fields);

  it('acepta fórmulas correctas', () => {
    expect(err('abajo({fue} / 2)')).toBeNull();
    expect(err('MAX({fue}, 1, 2)')).toBeNull();
    expect(err('Mínimo({fue}; 3)')).toBeNull();
    expect(err('{a} + .5')).toBeNull();
  });

  it('explica los errores', () => {
    expect(err('')).toMatch(/vacía/);
    expect(err('{fue} +')).toMatch(/incompleta/);
    expect(err('({fue}')).toMatch(/paréntesis/);
    expect(err('{fue})')).toMatch(/Sobra/);
    expect(err('{fue} 2')).toMatch(/operador/);
    expect(err('{fue')).toMatch(/llave/);
    expect(err('{}')).toMatch(/sin clave/);
    expect(err('fue / 2')).toMatch(/llaves/);
    expect(err('abajo {fue}')).toMatch(/paréntesis/);
    expect(err('abajo({fue}, 2)')).toMatch(/un valor/);
    expect(err('{fue} % 2')).toMatch(/Símbolo/);
    expect(err('{nada} + 1')).toMatch(/«nada»/);
    expect(err('{equipo} + 1')).toMatch(/no es un número/);
    expect(err('{armas} + 1')).toMatch(/tabla/);
  });

  it('detecta que una fórmula dependa de sí misma', () => {
    expect(err('{x} + 1')).toMatch(/propio campo/);
    expect(formulaError('{a} + 1', 'b', fields)).toMatch(/sí misma/);
    expect(err('{a} + 1')).toBeNull();
  });

  it('lista las claves que usa', () => {
    expect(formulaRefs('{a} + max({b}; {a})').sort()).toEqual(['a', 'b']);
    expect(formulaRefs('{a} +')).toEqual([]);
  });
});

describe('fórmulas: campos', () => {
  it('se crean en bloque con su fórmula y se comprueban con los de la misma lista', () => {
    const r = parseBulkFields('Fuerza | número\nMitad | fórmula | abajo({fuerza} / 2)\nMal | formula\nOtra | cálculo | {nada}', 'G', 'text', []);
    expect(r.fields.map(x => [x.key, x.kind, x.formula])).toEqual([
      ['fuerza', 'number', undefined], ['mitad', 'formula', 'abajo({fuerza} / 2)'], ['otra', 'formula', '{nada}'],
    ]);
    expect(r.errors.map(e => [e.line, /fórmula/.test(e.reason) || /nada/.test(e.reason)])).toEqual([[3, true], [4, true]]);
  });

  it('nunca son editables por el jugador', () => {
    expect(playerEditableKeys([{ ...f('m', 'formula', '1'), playerEditable: true }, { ...f('n', 'number'), playerEditable: true }])).toEqual(['n']);
  });
});
