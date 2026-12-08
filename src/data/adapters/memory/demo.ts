/* Datos de ejemplo del backend en memoria. Ficticios: no usar nombres ni correos reales. */
import { newField, playerEditableKeys } from '@/domain/fields';
import type { FieldDef, Layout, Session, Zone } from '@/domain/types';
import { addDays, today } from '@/domain/time';

/** Foto de ejemplo: un dibujo sencillo (SVG) con un color y un texto. */
const demoPhoto = (color: string, text: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/>` +
  `<circle cx="320" cy="70" r="36" fill="#f3d98b" opacity=".8"/><path d="M0 230 L120 150 L220 210 L300 170 L400 220 V300 H0Z" fill="#00000055"/>` +
  `<text x="24" y="280" font-family="sans-serif" font-size="28" fill="#fff">${text}</text></svg>`)}`;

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
  fields.push(newField('Ataque', 'formula', 'Características', fields, 'abajo(({fuerza} + {destreza}) / 2)'));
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
        z('z11', 'ataque', 'text', 660, 560, 280, 80, { align: 'center' }),
      ],
    }],
  };

  // partidas y sesiones, con fechas relativas a hoy (siempre hay una próxima sesión)
  const now = today();
  const att = (p1: boolean, p2: boolean) => ({ 'demo-p1': { present: p1, characterId: 'demo-c1' }, 'demo-p2': { present: p2, characterId: 'demo-c3' } });
  const ses = (campaignId: string, days: number, extra: Partial<Session> = {}): Session => ({
    campaignId, memberIds: campaignId === 'demo-cp1' ? ['demo-p1', 'demo-p2'] : ['demo-p3'], date: addDays(now, days), status: 'played', title: '',
    actualStart: '18:15', actualEnd: '22:30', breakMinutes: 20,
    attendance: campaignId === 'demo-cp1' ? att(true, true) : { 'demo-p3': { present: true } }, summary: '', ...extra,
  });
  const sessions: Record<string, Session> = {
    'demo-s1': ses('demo-cp1', -56, {
      title: 'La llegada al pueblo', summary: 'Los personajes llegan al pueblo costero y oyen hablar de la cripta.', photos: ['demo-f1', 'demo-f2'],
      characterLog: { 'demo-c1': 'Aldara se gana la confianza del pescador.' },
    }),
    'demo-s2': ses('demo-cp1', -49, { title: 'El mapa falso', actualEnd: '23:10' }),
    'demo-s3': ses('demo-cp1', -42, { status: 'cancelled', actualStart: '', actualEnd: '', breakMinutes: undefined }),
    'demo-s4': ses('demo-cp1', -35, { title: 'Bajo la cripta', attendance: att(true, false) }),
    'demo-s5': ses('demo-cp1', -21, { title: 'Muerte de Cael', actualEnd: '21:40' }),
    'demo-s6': ses('demo-cp1', -7, { title: 'El guardián', actualStart: '', actualEnd: '', breakMinutes: undefined, realHours: 3.5, attendance: att(true, false) }),
    'demo-s7': ses('demo-cp1', 3, { status: 'planned', actualStart: '18:00', actualEnd: '', breakMinutes: undefined }),
    'demo-s8': ses('demo-cp2', -120, {
      title: 'Una noche en el faro', actualEnd: '23:45', memberIds: ['demo-p1', 'demo-p3'],
      attendance: { 'demo-p1': { present: true, characterId: 'demo-c1' }, 'demo-p3': { present: true } },
    }),
  };

  return {
    adventures: {
      'demo-a1': { gameId: 'demo-g1', name: 'La Cripta Hundida', source: 'Suplemento de ejemplo', plannedHours: 40, description: 'Una cripta bajo un pueblo costero.', sagaId: 'demo-sg1', arcId: 'arco-1', order: 1 },
      'demo-a3': { gameId: 'demo-g1', name: 'El Templo Sumergido', source: 'Suplemento de ejemplo', plannedHours: 30, description: '', sagaId: 'demo-sg1', arcId: 'arco-2', order: 1 },
      'demo-a2': { gameId: 'demo-g1', name: 'El Faro', source: '', plannedHours: 5, description: '' },
    },
    sagas: {
      'demo-sg1': {
        gameId: 'demo-g1', name: 'Las Mareas', description: 'Campaña de ejemplo en dos arcos.', source: 'Suplemento de ejemplo', plannedHours: 80, hasArcs: true,
        arcs: [{ id: 'arco-1', name: 'Libro 1 — La costa', description: '' }, { id: 'arco-2', name: 'Libro 2 — El fondo', description: '' }],
      },
    },
    campaigns: {
      'demo-cp1': {
        name: 'La Cripta Hundida', gameId: 'demo-g1', adventureId: 'demo-a1', groupId: 'demo-k1', masterId: 'demo-p3',
        members: [{ playerId: 'demo-p1', characterId: 'demo-c1', characterName: 'Aldara' }, { playerId: 'demo-p2', characterId: 'demo-c3', characterName: 'Cael' }], memberIds: ['demo-p1', 'demo-p2'], attendedIds: ['demo-p1', 'demo-p2'],
        layoutId: 'demo-l1', status: 'active', description: 'Campaña de los jueves.',
        frequencyDays: 7, defaultStartTime: '18:00',
      },
      'demo-cp2': {
        name: 'El Faro', gameId: 'demo-g1', adventureId: 'demo-a2', groupId: 'demo-k2', masterId: 'demo-p2',
        members: [{ playerId: 'demo-p1', characterId: 'demo-c1', characterName: 'Aldara' }, { playerId: 'demo-p3' }], memberIds: ['demo-p1', 'demo-p3'],
        attendedIds: ['demo-p1', 'demo-p3'], status: 'finished', description: '',
        frequencyDays: 0, defaultStartTime: '18:00',
      },
    },
    sessions: sessions as unknown as Record<string, Record<string, unknown>>,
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
      'demo-p2': { name: 'Jordi Prueba', active: true, isMaster: true },
      'demo-p3': { name: 'Laia Demo', active: true, isMaster: true },
      'demo-p4': { name: 'Pau Ficticio', active: false },
    },
    playerNotes: {
      'demo-p1': { notes: 'Prefiere partidas de terror.' },
    },
    playerContacts: {
      'demo-p1': { email: 'marta@example.com', phone: '600 000 001' },
    },
    adventureNotes: {
      'demo-a1': { notes: 'El guardián es el alcalde.', links: [{ url: 'https://example.com/guion', description: 'Guion de la aventura' }] },
    },
    sessionNotes: {
      'demo-s1': { notes: 'Han pasado de largo la pista del faro.', characters: { 'demo-c1': 'Su hermana es la que vigila la cripta.' } },
    },
    ratingTotals: {
      'demo-cp2': { sum: 8, count: 1 },
    },
    ratingComments: {
      'demo-cp2__demo-p3': { campaignId: 'demo-cp2', playerId: 'demo-p3', comment: 'Muy buen ambiente en el faro.', read: false },
    },
    sessionImages: {
      'demo-f1': { sessionId: 'demo-s1', campaignId: 'demo-cp1', image: demoPhoto('#2c5f7c', 'Puerto'), width: 400, height: 300 },
      'demo-f2': { sessionId: 'demo-s1', campaignId: 'demo-cp1', image: demoPhoto('#6b4a2b', 'Cripta'), width: 400, height: 300 },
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
