import { describe, expect, it } from 'vitest';
import type { Campaign, Session, WithId } from './types';
import {
  byPlayer, campaignLayoutFor, frequencyLabel, lastAndNext, memberIdsOf, newCampaign, newSession, numberSessions, plannedMin,
  progress, realMin, sessionMemberIds, sortCampaigns, suggestCharacter, summarize,
} from './campaigns';
import { addDays, addMinutes, dayDiff, fmtDuration, fmtHours, fmtPct, fmtSigned, parseNumber, span, toMinutes } from './time';

const camp = (extra: Partial<WithId<Campaign>> = {}): WithId<Campaign> => ({
  id: 'c1', ...newCampaign({ name: 'P', gameId: 'g', adventureId: 'a', groupId: 'k', masterId: 'm', members: [], startDate: '2026-01-01' }),
  ...extra,
});
let n = 0;
const sess = (extra: Partial<Session> = {}): WithId<Session> => ({
  id: `s${++n}`, campaignId: 'c1', memberIds: [], date: '2026-01-01', status: 'played', title: '',
  plannedStart: '', plannedEnd: '', actualStart: '', actualEnd: '', attendance: {}, notes: '', ...extra,
});

describe('horas y fechas', () => {
  it('lee horas y calcula duraciones, también pasando de medianoche', () => {
    expect(toMinutes('18:30')).toBe(1110);
    expect(toMinutes('25:00')).toBeNull();
    expect(span('18:00', '22:30')).toBe(270);
    expect(span('22:00', '01:00')).toBe(180);
    expect(span('', '01:00')).toBeNull();
    expect(addMinutes('22:00', 240)).toBe('02:00');
    expect(addMinutes('', 240)).toBe('');
  });
  it('suma días y cuenta diferencias sin líos de horario de verano', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(dayDiff('2026-03-28', '2026-03-30')).toBe(2);
    expect(dayDiff('2026-12-31', '2027-01-07')).toBe(7);
  });
  it('lee números escritos con coma', () => {
    expect(parseNumber('3,5')).toBe(3.5);
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('abc')).toBeUndefined();
  });
  it('escribe duraciones en español', () => {
    expect(fmtDuration(225)).toBe('3 h 45 min');
    expect(fmtDuration(0)).toBe('0 min');
    expect(fmtSigned(-60)).toBe('−1 h');
    expect(fmtSigned(15)).toBe('+15 min');
    expect(fmtHours(2250)).toBe('37,5 h');
    expect(fmtPct(0.915)).toBe('92 %');
  });
});

describe('sesiones', () => {
  it('horas previstas: el horario o, si no hay, la duración de la partida', () => {
    expect(plannedMin(sess({ plannedStart: '18:00', plannedEnd: '21:00' }), camp())).toBe(180);
    expect(plannedMin(sess(), camp({ plannedSessionHours: 3.5 }))).toBe(210);
    expect(plannedMin(sess(), camp({ plannedSessionHours: undefined }))).toBeNull();
  });
  it('horas reales: horario menos pausas, o la duración escrita a mano', () => {
    expect(realMin(sess({ actualStart: '18:00', actualEnd: '22:00', breakMinutes: 30 }))).toBe(210);
    expect(realMin(sess({ realHours: 2.5 }))).toBe(150);
    expect(realMin(sess())).toBeNull();
  });
  it('numera las sesiones de cada partida sin contar las canceladas', () => {
    const a = sess({ date: '2026-01-08' }), b = sess({ date: '2026-01-01' }), x = sess({ date: '2026-01-05', status: 'cancelled' });
    const o = sess({ campaignId: 'c2', date: '2026-01-02' });
    const m = numberSessions([a, b, x, o]);
    expect([m.get(b.id), m.get(a.id), m.get(x.id), m.get(o.id)]).toEqual([1, 2, undefined, 1]);
  });
  it('sesión nueva: convoca a todos con su personaje y propone el horario habitual', () => {
    const c = camp({ members: [{ playerId: 'p1', characterId: 'ch1' }, { playerId: 'p2' }], memberIds: ['p1', 'p2'], defaultStartTime: '18:00', plannedSessionHours: 4 });
    const s = newSession(c, '2000-01-01');
    expect(s.attendance).toEqual({ p1: { present: true, characterId: 'ch1' }, p2: { present: true } });
    expect([s.plannedStart, s.plannedEnd, s.status]).toEqual(['18:00', '22:00', 'played']);
    expect(newSession(c, '2999-01-01').status).toBe('planned');
  });
  it('los permisos de una sesión incluyen a los invitados de fuera de la partida', () => {
    expect(sessionMemberIds({ memberIds: ['p1', 'p2'] }, { p2: { present: true }, p9: { present: false } })).toEqual(['p1', 'p2', 'p9']);
    expect(memberIdsOf([{ playerId: 'p1' }, { playerId: 'p1', characterId: 'x' }])).toEqual(['p1']);
  });
  it('última jugada y próxima planificada', () => {
    const r = lastAndNext([sess({ date: '2026-02-01' }), sess({ date: '2026-02-20', status: 'planned' }), sess({ date: '2026-02-10', status: 'planned' })], '2026-02-05');
    expect(r.last).toBe('2026-02-01');
    expect(r.next?.date).toBe('2026-02-10');
  });
});

describe('estadísticas y avance', () => {
  const c = camp({ id: 'c1', plannedSessionHours: 4, frequencyDays: 7, targetHours: 40, startDate: '2026-01-01' });
  const ss = [
    sess({ date: '2026-01-01', actualStart: '18:00', actualEnd: '22:00', attendance: { p1: { present: true }, p2: { present: true } } }),
    sess({ date: '2026-01-08', actualStart: '18:00', actualEnd: '21:00', attendance: { p1: { present: true }, p2: { present: false } } }),
    sess({ date: '2026-01-22', realHours: 5, attendance: { p1: { present: true } } }),
    sess({ date: '2026-01-29', status: 'cancelled' }),
    sess({ date: '2026-02-05', status: 'planned' }),
  ];
  it('resume horas, asistencia y periodicidad', () => {
    const s = summarize(ss, new Map([['c1', c]]), '2026-02-01');
    expect([s.played, s.cancelled, s.upcoming.length]).toEqual([3, 1, 1]);
    expect(s.real).toBe(720);
    expect(s.planned).toBe(720);
    expect(s.deviation).toBe(0);
    expect(s.attendance).toBeCloseTo(4 / 5);
    expect(s.intervals).toEqual([7, 14]);
    expect(s.avgInterval).toBe(10.5);
    expect(s.sinceLast).toBe(10);
  });
  it('avance hacia el objetivo: plan y estimación al ritmo real', () => {
    const p = progress(c, ss, '2026-02-01');
    expect(p.target).toBe(2400);
    expect(p.pct).toBeCloseTo(0.3);
    expect(p.plannedSessions).toBe(10);
    expect(p.plannedEnd).toBe('2026-03-05');
    expect(p.expectedNow).toBe(5 * 240); // 31 días → 5 sesiones previstas
    expect(p.vsPlan).toBe(720 - 1200);
    expect(p.sessionsLeft).toBe(7); // faltan 28 h a 4 h de media
    expect(p.estEnd).toBe(addDays('2026-02-02', 63)); // próxima: 22 ene + 10,5 días; después, 6 más cada 10,5
    expect(p.delayDays).toBeGreaterThan(0);
  });
  it('sin objetivo de horas no hay avance', () => {
    expect(progress(camp({ targetHours: undefined }), ss).pct).toBeUndefined();
  });
  it('asistencia y horas por jugador', () => {
    const r = byPlayer(ss, new Map([['c1', c]]));
    const p2 = r.find(x => x.playerId === 'p2')!;
    expect([p2.conv, p2.pres, p2.real, p2.pct]).toEqual([2, 1, 240, 0.5]);
  });
  it('etiquetas de periodicidad', () => {
    expect(frequencyLabel(14)).toBe('Quincenal');
    expect(frequencyLabel(10)).toBe('Cada 10 días');
    expect(frequencyLabel(0)).toBe('Irregular');
  });
});

describe('partidas', () => {
  it('ordena: activas primero y, dentro, la jugada más recientemente', () => {
    const list = [camp({ id: 'a', name: 'A', status: 'finished' }), camp({ id: 'b', name: 'B' }), camp({ id: 'c', name: 'C' })];
    const last: Record<string, string> = { a: '2026-05-01', b: '2026-01-01', c: '2026-03-01' };
    expect(sortCampaigns(list, x => last[x.id] ?? null).map(x => x.id)).toEqual(['c', 'b', 'a']);
  });
  it('propone personaje solo si el jugador tiene una única ficha activa del juego', () => {
    const ch = (id: string, playerId: string, gameId = 'g', status: 'active' | 'dead' = 'active') =>
      ({ id, playerId, gameId, status, name: id, values: {} });
    expect(suggestCharacter('p1', 'g', [ch('x', 'p1'), ch('y', 'p1', 'otro'), ch('z', 'p1', 'g', 'dead')])).toBe('x');
    expect(suggestCharacter('p1', 'g', [ch('x', 'p1'), ch('w', 'p1')])).toBeUndefined();
  });
  it('layout de una ficha: el de su partida activa más reciente', () => {
    const cs = [
      camp({ id: 'old', layoutId: 'L1', members: [{ playerId: 'p', characterId: 'ch' }] }),
      camp({ id: 'new', layoutId: 'L2', members: [{ playerId: 'p', characterId: 'ch' }] }),
      camp({ id: 'fin', layoutId: 'L3', status: 'finished', members: [{ playerId: 'p', characterId: 'ch' }] }),
    ];
    const ss = [sess({ campaignId: 'old', date: '2026-01-01' }), sess({ campaignId: 'new', date: '2026-02-01' }), sess({ campaignId: 'fin', date: '2026-03-01' })];
    expect(campaignLayoutFor('ch', cs, ss)).toBe('L2');
    expect(campaignLayoutFor('otro', cs, ss)).toBeUndefined();
  });
});
