import { describe, expect, it } from 'vitest';
import { byName, initials, isValidEmail, matches, normalize, normalizeEmail, slugify, uniqueKey } from './text';
import {
  fieldsPatch, groupsOf, moveField, moveGroup, newColumn, newField, parseBulkFields, parseKind, renameGroup, zoneKindsFor,
} from './fields';
import { addOption, DEFAULT_LISTS, moveOption, renameOption } from './lists';
import type { FieldDef } from './types';

describe('texto', () => {
  it('normaliza sin acentos ni mayúsculas', () => {
    expect(normalize('  Àlex Pérez ÑANDÚ ')).toBe('alex perez nandu');
  });
  it('busca por palabras en cualquier orden', () => {
    expect(matches('Laia Pérez', 'perez la')).toBe(true);
    expect(matches('Laia Pérez', 'marta')).toBe(false);
    expect(matches('lo que sea', '')).toBe(true);
  });
  it('crea identificadores legibles', () => {
    expect(slugify('Vigor: reserva actual')).toBe('vigor-reserva-actual');
    expect(slugify('Campaña')).toBe('campana');
    expect(slugify('***')).toBe('campo');
  });
  it('evita claves repetidas', () => {
    expect(uniqueKey('fuerza', ['fuerza', 'fuerza-2'])).toBe('fuerza-3');
    expect(uniqueKey('fuerza', [])).toBe('fuerza');
  });
  it('ordena por nombre en español', () => {
    const l = [{ name: 'Óscar' }, { name: 'nil' }, { name: 'Ana' }].sort(byName).map(x => x.name);
    expect(l).toEqual(['Ana', 'nil', 'Óscar']);
  });
  it('correos e iniciales', () => {
    expect(normalizeEmail('  Alguien@Example.COM ')).toBe('alguien@example.com');
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(initials('Laia Pérez')).toBe('LP');
    expect(initials('marta')).toBe('M');
    expect(initials('')).toBe('?');
  });
});

describe('campos de ficha', () => {
  const base: FieldDef[] = [
    newField('Nombre', 'text', 'Identidad', []),
  ];

  it('crea campos con clave única y tabla por defecto', () => {
    const a = newField('Nombre', 'text', 'Identidad', base);
    expect(a.key).toBe('nombre-2');
    const t = newField('Habilidades', 'table', 'Tablas', base);
    expect(t.table?.columns.length).toBe(1);
    expect(t.playerEditable).toBe(false);
  });

  it('entiende los tipos en español', () => {
    expect(parseKind('Número')).toBe('number');
    expect(parseKind('texto largo')).toBe('longText');
    expect(parseKind('casilla')).toBe('check');
    expect(parseKind('nada')).toBeNull();
  });

  it('crea en bloque y avisa de las líneas que no entiende', () => {
    const r = parseBulkFields('Fuerza | número\n\nDestreza\nSuerte | rarísimo\n | texto\nNombre', 'Características', 'number', base);
    expect(r.fields.map(f => [f.key, f.kind, f.group])).toEqual([
      ['fuerza', 'number', 'Características'],
      ['destreza', 'number', 'Características'],
      ['nombre-2', 'number', 'Características'],
    ]);
    expect(r.errors.map(e => e.line)).toEqual([4, 5]);
  });

  it('mantiene la copia de claves editables por el jugador', () => {
    const f = [{ ...base[0]!, playerEditable: true }, newField('Equipo', 'longText', 'Textos', base)];
    expect(fieldsPatch(f).playerEditableKeys).toEqual(['nombre']);
  });

  it('agrupa, renombra y mueve', () => {
    let f: FieldDef[] = [
      newField('A', 'text', 'G1', []),
      newField('B', 'text', 'G2', []),
      newField('C', 'text', 'G1', []),
    ];
    expect(groupsOf(f)).toEqual(['G1', 'G2']);
    f = moveField(f, 'c', -1); // salta el campo de otro grupo
    expect(f.map(x => x.key)).toEqual(['c', 'b', 'a']);
    expect(moveField(f, 'c', -1)).toBe(f); // ya es el primero de su grupo
    f = moveGroup(f, 'G2', -1);
    expect(f.map(x => x.key)).toEqual(['b', 'c', 'a']);
    f = renameGroup(f, 'G1', 'Uno');
    expect(groupsOf(f)).toEqual(['G2', 'Uno']);
    expect(renameGroup(f, 'G2', '  ')).toBe(f);
  });

  it('formas de dibujar cada tipo', () => {
    expect(zoneKindsFor('text')).toContain('longText');
    expect(zoneKindsFor('portrait')).toEqual(['portrait']);
  });

  it('columnas de tabla con clave única', () => {
    const cols = [{ key: 'nombre', label: 'Nombre', kind: 'text' as const, width: 1 }];
    expect(newColumn('Nombre', 'dot', cols)).toMatchObject({ key: 'nombre-2', kind: 'dot' });
  });
});

describe('listas editables', () => {
  it('añade, renombra y mueve sin cambiar los ids', () => {
    let l = DEFAULT_LISTS.adventureOrigins;
    l = addOption(l, 'Publicada');
    expect(l.at(-1)).toEqual({ id: 'publicada-2', label: 'Publicada' });
    l = renameOption(l, 'homebrew', 'Casera');
    expect(l.find(o => o.id === 'homebrew')?.label).toBe('Casera');
    l = moveOption(l, 'homebrew', -1);
    expect(l[0]!.id).toBe('homebrew');
    expect(addOption(l, '  ')).toBe(l);
  });
});
