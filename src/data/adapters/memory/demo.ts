/* Datos de ejemplo del backend en memoria. Ficticios: no usar nombres ni correos reales. */
import { newField, playerEditableKeys } from '@/domain/fields';
import type { FieldDef } from '@/domain/types';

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

  return {
    games: {
      'demo-g1': {
        name: 'Juego de ejemplo', shortName: 'Ejemplo', description: 'Un juego inventado para probar la app.',
        color: '#c0392b', active: true, fields, playerEditableKeys: playerEditableKeys(fields),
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
  };
}
