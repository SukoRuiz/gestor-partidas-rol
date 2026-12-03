/* Datos de ejemplo del backend en memoria. Ficticios: no usar nombres ni correos reales. */
import { newField, playerEditableKeys } from '@/domain/fields';
import type { FieldDef, Layout, Zone } from '@/domain/types';

export function demoData(): Record<string, Record<string, Record<string, unknown>>> {
  const fields: FieldDef[] = [];
  const add = (label: string, kind: FieldDef['kind'], group: string, playerEditable = false) =>
    fields.push({ ...newField(label, kind, group, fields), playerEditable });
  add('Nombre', 'text', 'Identidad');
  add('Concepto', 'text', 'Identidad');
  add('Nivel', 'number', 'Identidad');
  add('Fuerza', 'number', 'Características');
  add('Destreza', 'number', 'Características');
  add('Mente', 'number', 'Características');
  add('Habilidades', 'table', 'Tablas');
  add('Retrato', 'portrait', 'Imagen', true);
  add('Equipo', 'longText', 'Textos', true);
  add('Notas', 'longText', 'Textos', true);
  const skills = fields.find(f => f.key === 'habilidades')!;
  skills.table = {
    rows: 8,
    columns: [
      { key: 'name', label: 'Habilidad', kind: 'text', width: 3 },
      { key: 'entrenada', label: 'Entrenada', kind: 'dot', width: 0.6 },
      { key: 'bono', label: 'Bono', kind: 'number', width: 0.7 },
    ],
  };

  // layout de ejemplo: una página en blanco (sin imagen de plantilla)
  const z = (id: string, field: string, kind: Zone['kind'], x: number, y: number, w: number, h: number, extra: Partial<Zone> = {}): Zone =>
    ({ id, field, kind, x, y, w, h, printable: true, ...extra });
  const layout: Layout = {
    gameId: 'demo-g1', name: 'Ficha básica', paper: 'A4',
    pages: [{
      id: 'p1', name: 'Anverso', width: 1000, height: 1414, hasImage: false,
      zones: [
        z('z1', 'nombre', 'text', 60, 60, 600, 50),
        z('z2', 'concepto', 'text', 60, 125, 600, 40),
        z('z3', 'nivel', 'text', 700, 60, 240, 105, { align: 'center', fontSize: 64 }),
        z('z4', 'fuerza', 'text', 60, 200, 170, 80, { align: 'center' }),
        z('z5', 'destreza', 'text', 250, 200, 170, 80, { align: 'center' }),
        z('z6', 'mente', 'text', 440, 200, 170, 80, { align: 'center' }),
        z('z7', 'retrato', 'portrait', 660, 200, 280, 340),
        z('z8', 'habilidades', 'table', 60, 320, 560, 320),
        z('z9', 'equipo', 'longText', 60, 680, 880, 300),
        z('z10', 'notas', 'longText', 60, 1010, 880, 340, { printable: false }),
      ],
    }],
  };

  return {
    games: {
      'demo-g1': {
        name: 'Juego de ejemplo', shortName: 'Ejemplo', description: 'Un juego inventado para probar la app.',
        color: '#c0392b', active: true, fields, playerEditableKeys: playerEditableKeys(fields), defaultLayoutId: 'demo-l1',
      },
      'demo-g2': {
        name: 'Otro juego', shortName: 'Otro', description: '', color: '#2e8b57', active: true, fields: [], playerEditableKeys: [],
      },
    },
    players: {
      'demo-p1': { name: 'Marta Ejemplo', active: true },
      'demo-p2': { name: 'Jordi Prueba', active: true },
      'demo-p3': { name: 'Laia Demo', active: true },
      'demo-p4': { name: 'Pau Ficticio', active: false },
    },
    playerNotes: {
      'demo-p1': { contact: 'marta@example.com', notes: 'Prefiere partidas de terror.' },
    },
    groups: {
      'demo-k1': { name: 'Los del jueves', description: 'Grupo de ejemplo', active: true, playerIds: ['demo-p1', 'demo-p2'] },
      'demo-k2': { name: 'Club de ejemplo', description: '', active: true, playerIds: ['demo-p2', 'demo-p3'] },
    },
    users: {
      'master@example.com': { role: 'master', active: true },
    },
    layouts: { 'demo-l1': layout as unknown as Record<string, unknown> },
    characters: {
      'demo-c1': {
        gameId: 'demo-g1', playerId: 'demo-p1', name: 'Aldara', status: 'active',
        values: {
          nombre: 'Aldara', concepto: 'Exploradora de ruinas', nivel: '3', fuerza: '12', destreza: '15', mente: '11',
          habilidades: [{ name: 'Trepar', entrenada: true, bono: '2' }, { name: 'Rastrear', bono: '1' }],
          equipo: '**Mochila**\n- Cuerda (15 m)\n- Linterna\n- *Mapa antiguo*',
        },
      },
      'demo-c2': { gameId: 'demo-g1', name: 'Borin', status: 'active', values: { nombre: 'Borin', concepto: 'Herrero' } },
      'demo-c3': { gameId: 'demo-g1', playerId: 'demo-p2', name: 'Cael', status: 'dead', values: { nombre: 'Cael' } },
    },
    characterNotes: { 'demo-c1': { notes: 'Su mapa es falso.' } },
  };
}
