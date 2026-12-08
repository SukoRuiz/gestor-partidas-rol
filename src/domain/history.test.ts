import { describe, expect, it } from 'vitest';
import type { Session, WithId } from './types';
import { campaignHistory, characterHistory, characterLogList, characterNotesList, memberCharacterName, sessionCharacters } from './history';

let n = 0;
const ses = (campaignId: string, date: string, extra: Partial<Session> = {}): WithId<Session> => ({
  id: `s${++n}`, campaignId, memberIds: [], date, status: 'played', title: '', actualStart: '', actualEnd: '', attendance: {}, summary: '', ...extra,
});

describe('historia', () => {
  it('de una partida: solo las jugadas, de la más antigua a la más reciente, con su número', () => {
    const list = [
      ses('k1', '2026-03-01'), ses('k1', '2026-01-01'), ses('k1', '2026-02-01', { status: 'cancelled' }),
      ses('k1', '2026-04-01', { status: 'planned' }), ses('k2', '2026-01-15'),
    ];
    const h = campaignHistory(list, 'k1');
    expect(h.map(e => [e.session.date, e.number])).toEqual([['2026-01-01', 1], ['2026-03-01', 2]]);
  });

  it('personajes de una sesión: los presentes con ficha, sin repetir y en orden', () => {
    const s = { attendance: { p1: { present: true, characterId: 'c2' }, p2: { present: true, characterId: 'c1' }, p3: { present: false, characterId: 'c3' }, p4: { present: true } } };
    const names: Record<string, string> = { c1: 'Aldara', c2: 'Borin', c3: 'Cael' };
    expect(sessionCharacters(s, id => names[id] ?? null)).toEqual(['Aldara', 'Borin']);
  });

  it('nombre del personaje desde la copia de la partida', () => {
    const c = { members: [{ playerId: 'p1', characterId: 'c1', characterName: 'Aldara' }, { playerId: 'p2', characterId: 'c2' }] };
    expect(memberCharacterName(c, 'c1')).toBe('Aldara');
    expect(memberCharacterName(c, 'c2')).toBeNull();
    expect(memberCharacterName(null, 'c1')).toBeNull();
  });

  it('de un personaje: las sesiones en las que estuvo, por partida', () => {
    const a = { p1: { present: true, characterId: 'c1' } };
    const list = [
      ses('k2', '2026-05-01', { attendance: a }),
      ses('k1', '2026-01-01', { attendance: a }),
      ses('k1', '2026-02-01', { attendance: { p1: { present: false, characterId: 'c1' } } }),
      ses('k1', '2026-03-01', { attendance: a }),
      ses('k1', '2026-04-01', { attendance: a, status: 'planned' }),
    ];
    const h = characterHistory(list, 'c1');
    expect(h.map(g => [g.campaignId, g.entries.map(e => [e.session.date, e.number])])).toEqual([
      ['k1', [['2026-01-01', 1], ['2026-03-01', 3]]],
      ['k2', [['2026-05-01', 1]]],
    ]);
  });

  it('de un personaje: también las sesiones con un apunte suyo aunque no viniera (D65)', () => {
    const list = [
      ses('k1', '2026-01-01', { attendance: { p1: { present: false, characterId: 'c1' } }, characterLog: { c1: 'Le cortan una pierna' } }),
      ses('k1', '2026-02-01', { attendance: { p1: { present: false, characterId: 'c1' } }, characterLog: { c1: '  ' } }),
    ];
    expect(characterHistory(list, 'c1').map(g => g.entries.map(e => e.session.date))).toEqual([['2026-01-01']]);
  });

  it('apuntes por personaje: solo los que tienen texto, por nombre', () => {
    const names: Record<string, string> = { c1: 'Borin', c2: 'Aldara' };
    expect(characterNotesList({ c1: 'Pierde un ojo', c2: 'Encuentra el mapa', c3: ' ' }, id => names[id] ?? null)).toEqual([
      { characterId: 'c2', name: 'Aldara', text: 'Encuentra el mapa' },
      { characterId: 'c1', name: 'Borin', text: 'Pierde un ojo' },
    ]);
    expect(characterNotesList(undefined, () => null)).toEqual([]);
  });

  it('apuntes con cómo acaba cada personaje (D74), y la muerte cuenta en su historia', () => {
    const s = ses('k1', '2026-05-01', { characterLog: { c1: 'Enloquece', c2: '  ' }, characterFate: { c1: 'retired', c3: 'dead' } });
    const names: Record<string, string> = { c1: 'Borin', c3: 'Aldara' };
    expect(characterLogList(s, id => names[id] ?? null)).toEqual([
      { characterId: 'c3', name: 'Aldara', text: '', fate: 'dead' },
      { characterId: 'c1', name: 'Borin', text: 'Enloquece', fate: 'retired' },
    ]);
    expect(characterLogList(s, id => names[id] ?? null, 'c1').length).toBe(1);
    expect(characterHistory([s], 'c3').length).toBe(1);
  });
});
