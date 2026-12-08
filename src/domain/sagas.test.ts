import { describe, expect, it } from 'vitest';
import type { Adventure, Campaign, Character, Saga, Session, WithId } from './types';
import { hoursCheck, moveItem, newArc, nextAdventure, nextOrder, placePatch, reorder, sagaOrder, sagaProgress, sagaStructure } from './sagas';
import { attendedIdsOf, hasAttended, missingMembers, newAdventure, newCampaign, nextCampaignData } from './campaigns';

const adv = (id: string, extra: Partial<Adventure> = {}): WithId<Adventure> => ({ id, ...newAdventure('g1', id), ...extra });
const saga = (extra: Partial<Saga> = {}): WithId<Saga> => ({
  id: 's1', gameId: 'g1', name: 'Campaña', description: '', source: '', hasArcs: true,
  arcs: [{ id: 'intro', name: 'Introducción', description: '' }, { id: 'libro-1', name: 'Libro 1', description: '' }], ...extra,
});

describe('campañas y arcos (D64)', () => {
  const advs = [
    adv('cap2', { sagaId: 's1', arcId: 'libro-1', order: 2 }),
    adv('cazador', { sagaId: 's1', arcId: 'intro', order: 1 }),
    adv('cap1', { sagaId: 's1', arcId: 'libro-1', order: 1 }),
    adv('suelta', { sagaId: 's1', arcId: 'borrado', order: 1 }),
    adv('otra'),
  ];

  it('estructura: arcos en orden, aventuras en orden y las de arcos borrados al final', () => {
    const st = sagaStructure(saga(), advs);
    expect(st.map(b => [b.arc?.id ?? null, b.adventures.map(a => a.id)])).toEqual([
      ['intro', ['cazador']], ['libro-1', ['cap1', 'cap2']], [null, ['suelta']],
    ]);
    // sin arcos: un solo bloque con todas en orden (mismo orden: por nombre)
    expect(sagaStructure(saga({ hasArcs: false }), advs).map(b => b.adventures.map(a => a.id))).toEqual([['cap1', 'cazador', 'suelta', 'cap2']]);
  });

  it('la siguiente aventura sigue el orden de la campaña, arco a arco', () => {
    expect(sagaOrder(saga(), advs).map(a => a.id)).toEqual(['cazador', 'cap1', 'cap2', 'suelta']);
    expect(nextAdventure(saga(), advs, 'cazador')?.id).toBe('cap1');
    expect(nextAdventure(saga(), advs, 'cap2')?.id).toBe('suelta');
    expect(nextAdventure(saga(), advs, 'suelta')).toBeNull();
    expect(nextAdventure(null, advs, 'cap1')).toBeNull();
  });

  it('ordena: al final del bloque y moviendo arriba o abajo', () => {
    expect(nextOrder([{ order: 1 }, { order: 4 }, {}])).toBe(5);
    expect(nextOrder([])).toBe(1);
    const block = [adv('a', { order: 1 }), adv('b', { order: 2 }), adv('c', { order: 3 })];
    expect(reorder(block, 'c', -1)).toEqual([{ id: 'c', order: 2 }, { id: 'b', order: 3 }]);
    expect(reorder(block, 'a', -1)).toEqual([]);
    expect(moveItem([{ id: 'x' }, { id: 'y' }], 'x', 1)).toEqual([{ id: 'y' }, { id: 'x' }]);
  });

  it('coloca una aventura en una campaña o arco (al final) y la saca a independiente', () => {
    // a otro arco: al final de ese arco
    expect(placePatch(advs[1]!, saga(), 'libro-1', advs)).toEqual({ sagaId: 's1', arcId: 'libro-1', order: 3 });
    // mismo sitio: conserva su orden
    expect(placePatch(advs[0]!, saga(), 'libro-1', advs)).toEqual({ sagaId: 's1', arcId: 'libro-1', order: 2 });
    // arco que no existe: sin arco
    expect(placePatch(advs[4]!, saga(), 'nada', advs).arcId).toBeUndefined();
    // campaña sin arcos: sin arco, al final de toda la campaña
    expect(placePatch(advs[4]!, saga({ hasArcs: false }), 'intro', advs)).toEqual({ sagaId: 's1', arcId: undefined, order: 3 });
    // fuera de la campaña: se quitan campaña, arco y orden
    expect(placePatch(advs[0]!, null, undefined, advs)).toEqual({ sagaId: undefined, arcId: undefined, order: undefined });
  });

  it('arcos con id estable', () => {
    expect(newArc('Libro 1 — El loco', saga().arcs)).toEqual({ id: 'libro-1-el-loco', name: 'Libro 1 — El loco', description: '' });
    expect(newArc('Libro 1', saga().arcs).id).toBe('libro-1-2');
  });

  it('comprueba que las horas de las aventuras suman las de la campaña', () => {
    expect(hoursCheck({ plannedHours: 150 }, [{ plannedHours: 100 }, { plannedHours: 50 }])).toEqual({ total: 150, sum: 150, missing: 0, matches: true });
    expect(hoursCheck({ plannedHours: 150 }, [{ plannedHours: 100 }, {}])).toEqual({ total: 150, sum: 100, missing: 1, matches: false });
    expect(hoursCheck({}, [{ plannedHours: 10 }]).matches).toBeNull();
    expect(hoursCheck({ plannedHours: 10 }, [{}]).matches).toBeNull();
  });

  it('avance por grupo: horas de sus partidas y la aventura por la que van', () => {
    const c = (id: string, adventureId: string, groupId: string, status: Campaign['status']): WithId<Campaign> =>
      ({ id, ...newCampaign({ name: id, gameId: 'g1', adventureId, groupId, masterId: 'm', members: [] }), status });
    const cs = [c('k1', 'cazador', 'g-a', 'finished'), c('k2', 'cap1', 'g-a', 'active'), c('k3', 'cazador', 'g-b', 'active'), c('k4', 'otra', 'g-a', 'active')];
    const s = (campaignId: string, realHours: number): Session => ({
      campaignId, memberIds: [], date: '2026-01-01', status: 'played', title: '', actualStart: '', actualEnd: '', attendance: {}, summary: '', realHours,
    });
    const p = sagaProgress(saga(), advs, cs, [s('k1', 4), s('k2', 3), s('k3', 2), s('k4', 9)]);
    expect(p.map(x => [x.groupId, x.real, x.campaigns.length, x.currentAdventureId])).toEqual([
      ['g-a', 420, 2, 'cap1'], ['g-b', 120, 1, 'cazador'],
    ]);
  });
});

describe('jugadores de sesión y de partida (D68)', () => {
  const s = (date: string, status: Session['status'], attendance: Session['attendance']): Session => ({
    campaignId: 'k1', memberIds: [], date, status, title: '', actualStart: '', actualEnd: '', attendance, summary: '',
  });

  it('quién ha venido: presentes en sesiones jugadas', () => {
    const ss = [
      s('2026-01-01', 'played', { p2: { present: true }, p1: { present: false } }),
      s('2026-02-01', 'planned', { p3: { present: true } }),
      s('2026-03-01', 'cancelled', { p4: { present: true } }),
    ];
    expect(attendedIdsOf(ss)).toEqual(['p2']);
    expect(hasAttended('p2', ss)).toBe(true);
    expect(hasAttended('p1', ss)).toBe(false);
    expect(hasAttended('p3', ss)).toBe(false);
  });

  it('los de la asistencia que no están en la partida', () => {
    const ss = [s('2026-01-01', 'played', { p1: { present: true }, p2: { present: true, characterId: 'c2' } })];
    expect(missingMembers({ members: [{ playerId: 'p1' }] }, ss)).toEqual([{ playerId: 'p2', characterId: 'c2' }]);
    expect(missingMembers({ members: [{ playerId: 'p1' }, { playerId: 'p2' }] }, ss)).toEqual([]);
  });

  it('partida de la siguiente aventura: mismos jugadores, con su ficha si sigue activa', () => {
    const base = { ...newCampaign({ name: 'K', gameId: 'g1', adventureId: 'cap1', groupId: 'k', masterId: 'm', layoutId: 'l1',
      members: [{ playerId: 'p1', characterId: 'c1' }, { playerId: 'p2', characterId: 'c2' }, { playerId: 'p3' }] }), frequencyDays: 14, defaultStartTime: '18:00', status: 'finished' as const };
    const ch = (id: string, playerId: string, status: Character['status'], updatedAt = ''): WithId<Character> =>
      ({ id, gameId: 'g1', playerId, name: id, status, values: {}, updatedAt });
    const chars = [ch('c1', 'p1', 'active'), ch('c2', 'p2', 'dead'), ch('c2b', 'p2', 'active'), ch('c3', 'p3', 'active')];
    const n = nextCampaignData(base, adv('cap2'), chars);
    expect(n).toMatchObject({
      name: 'cap2', adventureId: 'cap2', groupId: 'k', masterId: 'm', layoutId: 'l1', status: 'active', frequencyDays: 14, defaultStartTime: '18:00',
      members: [{ playerId: 'p1', characterId: 'c1' }, { playerId: 'p2', characterId: 'c2b' }, { playerId: 'p3', characterId: 'c3' }],
      memberIds: ['p1', 'p2', 'p3'],
    });
  });
});
