import { describe, expect, it } from 'vitest';
import type { Campaign, Session, WithId } from './types';
import { newCampaign } from './campaigns';
import {
  applyScope, breakdown, byMonth, charactersByStatus, hoursByPlayerAndGame, masterRanking, monthTicks, niceTicks, progressSeries,
  sessionSeries, yearsOf,
} from './stats';

const camp = (id: string, extra: Partial<WithId<Campaign>> = {}): WithId<Campaign> => ({
  id, ...newCampaign({ name: id, gameId: 'g1', adventureId: 'a1', groupId: 'k1', masterId: 'm', members: [] }),
  ...extra,
});
let n = 0;
const sess = (campaignId: string, date: string, extra: Partial<Session> = {}): WithId<Session> => ({
  id: `s${++n}`, campaignId, memberIds: [], date, status: 'played', title: '', actualStart: '', actualEnd: '', attendance: {}, summary: '', ...extra,
});

const cs = [
  camp('c1', { members: [{ playerId: 'p1' }], memberIds: ['p1'] }),
  camp('c2', { gameId: 'g2', groupId: 'k2', masterId: 'p1', members: [{ playerId: 'p2' }], memberIds: ['p2'], status: 'finished' }),
  camp('c3', { gameId: 'g2', adventureId: 'a2' }),
];
const ss = [
  sess('c1', '2025-12-10', { realHours: 4, attendance: { p1: { present: true } } }),
  sess('c1', '2026-01-10', { realHours: 3, attendance: { p1: { present: true }, p3: { present: false } } }),
  sess('c2', '2026-03-05', { realHours: 2, attendance: { p2: { present: true }, p3: { present: true } } }),
  sess('c2', '2026-03-20', { status: 'cancelled' }),
];

describe('ámbito', () => {
  it('filtra partidas por juego, grupo y master', () => {
    expect(applyScope({ gameId: 'g2' }, cs, ss).campaigns.map(c => c.id)).toEqual(['c2', 'c3']);
    expect(applyScope({ groupId: 'k1', masterId: 'm' }, cs, ss).campaigns.map(c => c.id)).toEqual(['c1', 'c3']);
    // campaña: las partidas de sus aventuras
    expect(applyScope({ sagaId: 'sg1' }, cs, ss, [{ id: 'a1', sagaId: 'sg1' }, { id: 'a2' }]).campaigns.map(c => c.id)).toEqual(['c1', 'c2']);
  });
  it('con año, solo las sesiones y partidas de ese año', () => {
    const r = applyScope({ year: '2026' }, cs, ss);
    expect(r.sessions).toHaveLength(3);
    expect(r.campaigns.map(c => c.id)).toEqual(['c1', 'c2']);
  });
  it('con jugador: donde juega, dirige o ha venido de invitado', () => {
    expect(applyScope({ playerId: 'p1' }, cs, ss).campaigns.map(c => c.id)).toEqual(['c1', 'c2']);
    expect(applyScope({ playerId: 'p3' }, cs, ss).sessions).toHaveLength(2);
  });
  it('años con sesiones, del más reciente al más antiguo', () => {
    expect(yearsOf(ss)).toEqual(['2026', '2025']);
  });
});

describe('series', () => {
  it('horas por mes, con los meses vacíos en medio', () => {
    const m = byMonth(ss);
    expect(m.map(x => x.key)).toEqual(['2025-12', '2026-01', '2026-02', '2026-03']);
    expect(m.map(x => x.real)).toEqual([240, 180, 0, 120]);
  });
  it('sesiones jugadas en orden con su número y asistencia', () => {
    const p = sessionSeries(ss);
    expect(p.map(x => [x.num, x.real, x.present, x.convoked])).toEqual([[1, 240, 1, 1], [2, 180, 1, 2], [1, 120, 2, 2]]);
  });
  it('evolución de una partida hacia las horas de su aventura', () => {
    const r = progressSeries(cs[0]!, { plannedHours: 20 }, ss.filter(s => s.campaignId === 'c1'), '2026-01-15');
    expect(r.points.map(p => p.hours)).toEqual([4, 7]);
    expect(r.target).toBe(20);
    expect(r.estimate?.[1]?.hours).toBe(20);
    expect(r.start).toBe('2025-12-10');
  });
});

describe('agrupaciones', () => {
  it('por juego: partidas y horas', () => {
    const rows = breakdown(cs, ss, c => c.gameId);
    expect(rows.map(r => [r.key, r.campaigns, r.sum.real])).toEqual([['g1', 1, 420], ['g2', 2, 120]]);
    expect(rows[1]!.finished).toBe(1);
  });
  it('horas por jugador y juego (solo cuando vino)', () => {
    const r = hoursByPlayerAndGame(ss, id => cs.find(c => c.id === id)?.gameId);
    expect(r.games).toEqual(['g1', 'g2']);
    expect(r.rows.find(x => x.playerId === 'p1')).toEqual({ playerId: 'p1', total: 420, byGame: { g1: 420 } });
    expect(r.rows.find(x => x.playerId === 'p3')?.byGame).toEqual({ g2: 120 });
  });
  it('fichas por estado', () => {
    const chars = [{ status: 'active' as const, gameId: 'g1' }, { status: 'dead' as const, gameId: 'g1' }, { status: 'dead' as const, gameId: 'g2' }];
    expect(charactersByStatus(chars, c => c.gameId)).toEqual([
      { key: 'g1', total: 2, active: 1, dead: 1, retired: 0 }, { key: 'g2', total: 1, active: 0, dead: 1, retired: 0 },
    ]);
  });
  it('masters: lo que ha dirigido cada uno', () => {
    const r = masterRanking(cs, ss);
    expect(r.map(x => [x.masterId, x.campaigns, x.played, x.real, x.players])).toEqual([['m', 2, 2, 420, 1], ['p1', 1, 1, 120, 2]]);
  });
});

describe('ejes', () => {
  it('marcas redondas', () => {
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(40)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });
  it('primeros de mes entre dos fechas', () => {
    expect(monthTicks('2026-01-15', '2026-04-10')).toEqual(['2026-02-01', '2026-03-01', '2026-04-01']);
  });
});
