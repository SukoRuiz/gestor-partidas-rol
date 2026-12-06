import { describe, expect, it } from 'vitest';
import { continueList, prefixLines, renderMarkdown, wrapSelection } from './markdown';
import { DEFAULT_TEXT_STYLE, effectiveTextStyle, mergeTextStyle, textStyleCss } from './textStyle';
import { assignField, blankPageSize, dragDivider, fitInPage, layoutNeedsRounding, newZone, orphanZones, paperMM, rescalePage, roundLayoutPages, tableCells, unplacedFields, zoneBorderTone, zoneTone } from './layouts';
import { nameField, newCharacter, setCell, stepsTotal, valuePatch } from './characters';
import type { FieldDef, Layout, LayoutPage } from './types';

const f = (key: string, kind: FieldDef['kind'], label = key, extra: Partial<FieldDef> = {}): FieldDef =>
  ({ key, label, kind, group: 'G', playerEditable: false, ...extra });

describe('markdown', () => {
  it('escapa el HTML', () => {
    expect(renderMarkdown('<script>x</script> & "a"')).toBe('<p>&lt;script&gt;x&lt;/script&gt; &amp; &quot;a&quot;</p>');
  });
  it('da formato a títulos, negrita, cursiva y listas anidadas', () => {
    expect(renderMarkdown('# T\n**b** y *c*\n- a\n  - b\n- c')).toBe(
      '<h1>T</h1><p><strong>b</strong> y <em>c</em></p><ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  });
  it('listas numeradas, citas y separadores', () => {
    expect(renderMarkdown('3. tres\n4. cuatro\n\n> cita\n---')).toBe(
      '<ol start="3"><li>tres</li><li>cuatro</li></ol><blockquote>cita</blockquote><hr>');
  });
  it('ayudas de edición', () => {
    expect(wrapSelection('hola mundo', 5, 10, '**').value).toBe('hola **mundo**');
    expect(prefixLines('uno\n- dos', 0, 9, () => '1. ').value).toBe('1. uno\n1. dos');
    expect(continueList('- a', 3)?.value).toBe('- a\n- ');
    expect(continueList('2. a', 4)?.value).toBe('2. a\n3. ');
    expect(continueList('- ', 2)?.value).toBe('');
    expect(continueList('texto', 5)).toBeNull();
  });
});

describe('estilo de texto', () => {
  it('el layout sustituye solo lo que define', () => {
    const s = effectiveTextStyle({ base: { fontFamily: 'serif' }, elements: { h1: { color: '#ff0000' } } }, { base: { color: '#00ff00' }, elements: { h1: { fontSize: 2 } } });
    expect(s.base).toMatchObject({ fontFamily: 'serif', color: '#00ff00', fontSize: DEFAULT_TEXT_STYLE.base.fontSize });
    expect(s.elements.h1).toMatchObject({ color: '#ff0000', fontSize: 2, fontWeight: 800 });
  });
  it('los valores vacíos no tapan lo heredado', () => {
    expect(mergeTextStyle({ base: { color: '#111' }, elements: {} }, { base: { color: '' }, elements: {} }).base.color).toBe('#111');
  });
  it('genera CSS limitado a la ficha y sin valores peligrosos', () => {
    const css = textStyleCss({ base: { fontFamily: 'hand', color: 'red;}body{x' }, elements: { quote: { fontSize: 99, fontStyle: 'italic' } } }, '.s1');
    expect(css).toContain(".s1{font-family:'Caveat'");
    expect(css).not.toContain('body');
    expect(css).toContain('.s1 .md blockquote{font-size:4em;font-style:italic}');
  });
});

describe('layouts', () => {
  const page: LayoutPage = { id: 'p1', name: 'P', width: 1000, height: 500, hasImage: false, zones: [] };
  it('papel y páginas en blanco', () => {
    expect(paperMM('A4', page)).toEqual([297, 210]);
    expect(blankPageSize('A4', 'portrait')).toEqual({ width: 1000, height: 1414 });
  });
  it('las zonas quedan dentro de la página', () => {
    expect(fitInPage({ x: 990, y: -5, w: 50, h: 2 }, page)).toEqual({ x: 950, y: 0, w: 50, h: 4 });
    expect(fitInPage({ x: 10.4, y: 20.6, w: 50.5, h: 9.4 }, page)).toEqual({ x: 10, y: 21, w: 51, h: 9 });
  });
  it('pasa los layouts antiguos a px enteros redondeando los bordes', () => {
    const z = (id: string, x: number, w: number) => ({ id, field: '', kind: 'text' as const, x, y: 10.5, w, h: 20.25, printable: true });
    const p = { ...page, zones: [z('a', 10.5, 30.25), z('b', 40.75, 10)] };
    expect(layoutNeedsRounding({ pages: [p] })).toBe(true);
    const [r] = roundLayoutPages([p]);
    expect(r!.zones.map(({ x, y, w, h }) => ({ x, y, w, h }))).toEqual([{ x: 11, y: 11, w: 30, h: 20 }, { x: 41, y: 11, w: 10, h: 20 }]);
    // la primera acaba donde empieza la segunda, como antes
    expect(r!.zones[0]!.x + r!.zones[0]!.w).toBe(r!.zones[1]!.x);
    expect(layoutNeedsRounding({ pages: [r!] })).toBe(false);
  });
  it('colores de las zonas: seleccionada > no imprimible > editable > normal', () => {
    const on = { playerEditable: true }, off = { playerEditable: false };
    expect(zoneTone({ printable: false }, on, true)).toBe('selected');
    expect(zoneTone({ printable: false }, on, false)).toBe('hidden');
    expect(zoneTone({ printable: true }, on, false)).toBe('player');
    expect(zoneTone({ printable: true }, off, false)).toBe('normal');
    expect(zoneTone({ printable: true }, null, false)).toBe('normal');
    expect(zoneBorderTone(on)).toBe('player');
    expect(zoneBorderTone(null)).toBe('missing');
  });
  it('al asignar un campo toma su tipo y valores por defecto', () => {
    const z = newZone({ x: 0, y: 0, w: 10, h: 10 }, page, f('ok', 'check', 'Ok', { defaults: { align: 'center' } }));
    expect(z).toMatchObject({ id: 'z1', field: 'ok', kind: 'check', align: 'center', printable: true });
    // un campo de texto largo se puede dibujar como texto: si ya lo era, se conserva
    expect(assignField({ ...z, kind: 'text', field: 'x' }, f('n', 'longText')).kind).toBe('text');
  });
  it('reescala las zonas al cambiar la imagen', () => {
    const p = { ...page, zones: [{ id: 'z1', field: '', kind: 'text' as const, x: 100, y: 100, w: 50, h: 20, printable: true }] };
    expect(rescalePage(p, 2000, 1000).zones[0]).toMatchObject({ x: 200, y: 200, w: 100, h: 40 });
  });
  it('divide las tablas en celdas y mueve sus columnas', () => {
    const t = f('t', 'table', 'T', { table: { rows: 2, columns: [{ key: 'a', label: 'A', kind: 'text', width: 3 }, { key: 'b', label: 'B', kind: 'check', width: 1 }] } });
    const z = { id: 'z1', field: 't', kind: 'table' as const, x: 0, y: 0, w: 400, h: 100, printable: true };
    const cells = tableCells(z, t);
    expect(cells).toHaveLength(4);
    expect(cells[1]).toMatchObject({ row: 0, x: 300, w: 100, h: 50 });
    expect(dragDivider(z, t, 0, -100)).toEqual([{ key: 'a', width: 2 }, { key: 'b', width: 2 }]);
  });
  it('detecta zonas huérfanas y campos sin colocar', () => {
    const l: Layout = { gameId: 'g', name: 'L', paper: 'A4', pages: [{ ...page, zones: [{ id: 'z1', field: 'x', kind: 'text', x: 0, y: 0, w: 5, h: 5, printable: true }] }] };
    expect(orphanZones(l, [f('a', 'text')]).map(z => z.field)).toEqual(['x']);
    expect(unplacedFields(l, [f('a', 'text'), f('x', 'text')]).map(x => x.key)).toEqual(['a']);
  });
});

describe('fichas', () => {
  const game = { id: 'g', fields: [f('clase', 'text', 'Clase'), f('nombre', 'text', 'Nombre del personaje')] };
  it('encuentra el campo nombre', () => {
    expect(nameField(game)?.key).toBe('nombre');
    expect(nameField({ ...game, nameFieldKey: 'clase' })?.key).toBe('clase');
  });
  it('ficha nueva con el nombre en su campo', () => {
    expect(newCharacter(game, 'Ana', 'p1')).toEqual({ gameId: 'g', name: 'Ana', status: 'active', values: { nombre: 'Ana' }, playerId: 'p1' });
  });
  it('cambiar el campo nombre actualiza también la copia', () => {
    expect(valuePatch(game, 'nombre', ' Bea ')).toEqual({ 'values.nombre': ' Bea ', name: 'Bea' });
    expect(valuePatch(game, 'clase', '')).toEqual({ 'values.clase': undefined });
  });
  it('suma los incrementos', () => {
    expect(stepsTotal('10\n+4\n+7')).toBe(21);
    expect(stepsTotal('')).toBeNull();
  });
  it('celdas de tabla sin filas vacías al final', () => {
    const r = setCell([], 2, 'a', 'x');
    expect(r).toEqual([{}, {}, { a: 'x' }]);
    expect(setCell(r, 2, 'a', '')).toEqual([]);
  });
});
