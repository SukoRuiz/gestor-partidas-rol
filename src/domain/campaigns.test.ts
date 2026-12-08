import { describe, expect, it } from 'vitest';
import type { Campaign, Session, WithId } from './types';
import {
  memberNameUpdates, withCharacterNames,
  byPlayer, campaignLayoutFor, isOngoing, lastAndNext, memberIdsOf, membersWithSessionCharacters, newCampaign, newSession, numberSessions,
  fillSessionCharacters, plannedWithout, progress, realMin, renameKey, retargetSession, sessionMemberIds, sortCampaigns, suggestCharacter, summarize,
} from './campaigns';
import { addDays, addMinutes, dayDiff, fmtDuration, fmtHours, fmtPct, fmtSigned, parseNumber, span, toMinutes } from './time';

const camp = (extra: Partial<WithId<Campaign>> = {}): WithId<Campaign> => ({
  id: 'c1', ...newCampaign({ name: 'P', gameId: 'g', adventureId: 'a', groupId: 'k', masterId: 'm', members: [] }),
  ...extra,
});
let n = 0;
const sess = (extra: Partial<Session> = {}): WithId<Session> => ({
  id: `s${++n}`, campaignId: 'c1', memberIds: [], date: '2026-01-01', status: 'played', title: '',
  actualStart: '', actualEnd: '', attendance: {}, summary: '', ...extra,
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
  it('horas jugadas: horario menos pausas, o la duración escrita a mano', () => {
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
  it('sesión nueva: convoca a todos con su personaje y propone la hora de la sesión anterior', () => {
    const c = camp({ members: [{ playerId: 'p1', characterId: 'ch1' }, { playerId: 'p2' }], memberIds: ['p1', 'p2'] });
    const prev = [sess({ date: '1999-12-01', actualStart: '17:00' }), sess({ date: '1999-12-08', actualStart: '18:00' }), sess({ date: '1999-12-15' })];
    const s = newSession(c, { date: '2000-01-01', sessions: prev });
    expect(s.attendance).toEqual({ p1: { present: true, characterId: 'ch1' }, p2: { present: true } });
    expect([s.actualStart, s.actualEnd, s.status]).toEqual(['18:00', '', 'played']);
    expect(newSession(c, { date: '2999-01-01' }).status).toBe('planned');
    expect(newSession(c, { date: '2000-01-01' }).actualStart).toBe('');
  });
  it('sesión nueva: no convoca a quien tiene la ficha muerta o retirada (D74)', () => {
    const c = camp({ members: [{ playerId: 'p1', characterId: 'ch1' }, { playerId: 'p2', characterId: 'ch2' }, { playerId: 'p3' }], memberIds: ['p1', 'p2', 'p3'] });
    const s = newSession(c, { date: '2000-01-01', statusOf: id => (id === 'ch2' ? 'dead' : 'active') });
    expect(Object.keys(s.attendance)).toEqual(['p1', 'p3']);
    expect(s.memberIds).toEqual(['p1', 'p2', 'p3']);
  });
  it('cambiar la ficha de la partida la corrige en las sesiones, con sus apuntes (D72)', () => {
    const s = sess({
      attendance: { p1: { present: true, characterId: 'old' }, p2: { present: false, characterId: 'x' } },
      characterLog: { old: 'Pierde el mapa', x: 'Nada' }, characterFate: { old: 'dead' },
    });
    expect(retargetSession(s, 'p1', 'new')).toEqual({
      attendance: { p1: { present: true, characterId: 'new' }, p2: { present: false, characterId: 'x' } },
      characterLog: { new: 'Pierde el mapa', x: 'Nada' }, characterFate: { new: 'dead' },
    });
    expect(retargetSession(s, 'p1', 'old')).toBeNull();
    expect(retargetSession(s, 'p9', 'new')).toBeNull();
    expect(retargetSession(s, 'p2', undefined)).toEqual({ attendance: { p1: { present: true, characterId: 'old' }, p2: { present: false } }, characterLog: { old: 'Pierde el mapa' } });
    expect(renameKey({ a: 1 }, 'b', 'c')).toBeNull();
  });
  it('a quien no tiene ficha en la partida se le pone la de su sesión más reciente', () => {
    const ss = [sess({ date: '2026-01-01', attendance: { p2: { present: true, characterId: 'a' } } }), sess({ date: '2026-02-01', attendance: { p2: { present: true, characterId: 'b' } } })];
    expect(membersWithSessionCharacters({ members: [{ playerId: 'p1', characterId: 'z' }, { playerId: 'p2' }] }, ss))
      .toEqual([{ playerId: 'p1', characterId: 'z' }, { playerId: 'p2', characterId: 'b' }]);
    expect(membersWithSessionCharacters({ members: [{ playerId: 'p1', characterId: 'z' }] }, ss)).toBeNull();
  });
  it('puesta al día: pone la ficha de la partida a quien no tiene en la sesión, sin tocar las demás', () => {
    const members = [{ playerId: 'p1', characterId: 'a' }, { playerId: 'p2', characterId: 'b' }, { playerId: 'p3' }];
    const s = sess({ attendance: { p1: { present: true }, p2: { present: false, characterId: 'x' }, p3: { present: true } } });
    expect(fillSessionCharacters(members, s)).toEqual({ p1: { present: true, characterId: 'a' }, p2: { present: false, characterId: 'x' }, p3: { present: true } });
    expect(fillSessionCharacters(members, sess({ attendance: { p2: { present: true, characterId: 'x' } } }))).toBeNull();
  });
  it('quien muere sale de las sesiones planificadas posteriores', () => {
    const a = sess({ date: '2026-01-01', status: 'planned', attendance: { p1: { present: true } } });
    const b = sess({ date: '2026-03-01', status: 'planned', attendance: { p1: { present: true }, p2: { present: true } } });
    const c2 = sess({ date: '2026-04-01', status: 'played', attendance: { p1: { present: true } } });
    const r = plannedWithout([a, b, c2], 'p1', { date: '2026-02-01', actualStart: '' });
    expect(r.map(x => x.s.id)).toEqual([b.id]);
    expect(r[0]!.attendance).toEqual({ p2: { present: true } });
    expect(plannedWithout([a, b, c2], 'p1').length).toBe(2);
  });
  it('en pausa cuenta como en curso', () => {
    expect([isOngoing({ status: 'active' }), isOngoing({ status: 'paused' }), isOngoing({ status: 'finished' })]).toEqual([true, true, false]);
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
  const c = camp({ id: 'c1' }); // empieza con su primera sesión (1 de enero)
  const adv = { plannedHours: 40 };
  const ss = [
    sess({ date: '2026-01-01', actualStart: '18:00', actualEnd: '22:00', attendance: { p1: { present: true }, p2: { present: true } } }),
    sess({ date: '2026-01-08', actualStart: '18:00', actualEnd: '21:00', attendance: { p1: { present: true }, p2: { present: false } } }),
    sess({ date: '2026-01-22', realHours: 5, attendance: { p1: { present: true } } }),
    sess({ date: '2026-01-29', status: 'cancelled' }),
    sess({ date: '2026-02-05', status: 'planned' }),
  ];
  it('resume horas, asistencia y periodicidad', () => {
    const s = summarize(ss, '2026-02-01');
    expect([s.played, s.cancelled, s.upcoming.length]).toEqual([3, 1, 1]);
    expect(s.real).toBe(720);
    expect(s.avgReal).toBe(240);
    expect(s.attendance).toBeCloseTo(4 / 5);
    expect(s.intervals).toEqual([7, 14]);
    expect(s.avgInterval).toBe(10.5);
    expect(s.sinceLast).toBe(10);
  });
  it('avance hacia las horas de la aventura: estimación al ritmo real', () => {
    const p = progress(c, adv, ss, '2026-02-01');
    expect(p.target).toBe(2400);
    expect(p.pct).toBeCloseTo(0.3);
    expect(p.perSession).toBe(240); // media de las jugadas: (4 + 3 + 5) / 3
    expect(p.sessionsLeft).toBe(7); // faltan 28 h a 4 h de media
    expect(p.estEnd).toBe(addDays('2026-02-02', 63)); // próxima: 22 ene + 10,5 días; después, 6 más cada 10,5
  });
  it('sin horas previstas en la aventura no hay avance', () => {
    expect(progress(c, { plannedHours: undefined }, ss).pct).toBeUndefined();
    expect(progress(c, null, ss).target).toBeNull();
  });
  it('sin sesiones jugadas: avance a cero y sin estimaciones', () => {
    const p = progress(c, adv, [], '2026-02-01');
    expect([p.pct, p.sessionsLeft, p.estEnd]).toEqual([0, undefined, undefined]);
  });
  it('asistencia y horas por jugador', () => {
    const r = byPlayer(ss);
    const p2 = r.find(x => x.playerId === 'p2')!;
    expect([p2.conv, p2.pres, p2.real, p2.pct]).toEqual([2, 1, 240, 0.5]);
  });
});

describe('partidas', () => {
  it('ordena: activas primero y, dentro, la jugada más recientemente', () => {
    const list = [camp({ id: 'a', name: 'A', status: 'finished' }), camp({ id: 'b', name: 'B' }), camp({ id: 'c', name: 'C' })];
    const last: Record<string, string> = { a: '2026-05-01', b: '2026-01-01', c: '2026-03-01' };
    expect(sortCampaigns(list, x => last[x.id] ?? null).map(x => x.id)).toEqual(['c', 'b', 'a']);
  });
  it('pone la ficha activa del jugador en ese juego (la más reciente si tiene varias)', () => {
    const ch = (id: string, playerId: string, gameId = 'g', status: 'active' | 'dead' = 'active', updatedAt = '2026-01-01') =>
      ({ id, playerId, gameId, status, name: id, values: {}, updatedAt });
    expect(suggestCharacter('p1', 'g', [ch('x', 'p1'), ch('y', 'p1', 'otro'), ch('z', 'p1', 'g', 'dead', '2026-09-01')])).toBe('x');
    expect(suggestCharacter('p1', 'g', [ch('x', 'p1'), ch('w', 'p1', 'g', 'active', '2026-05-01')])).toBe('w');
    expect(suggestCharacter('p1', 'g', [ch('z', 'p1', 'g', 'dead')])).toBeUndefined();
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

describe('nombre del personaje en la partida', () => {
  const names: Record<string, string> = { ch1: 'Heroína', ch2: 'Bribón' };
  const nameOf = (id: string) => names[id] ?? null;
  it('copia el nombre y no deja claves vacías', () => {
    expect(withCharacterNames([{ playerId: 'p1', characterId: 'ch1' }, { playerId: 'p2' }, { playerId: 'p3', characterId: 'borrada', characterName: 'Vieja' }], nameOf))
      .toEqual([{ playerId: 'p1', characterId: 'ch1', characterName: 'Heroína' }, { playerId: 'p2' }, { playerId: 'p3', characterId: 'borrada' }]);
  });
  it('solo propone las partidas que han cambiado', () => {
    const cs = [
      { id: 'a', members: [{ playerId: 'p1', characterId: 'ch1', characterName: 'Heroína' }] },
      { id: 'b', members: [{ playerId: 'p2', characterId: 'ch2', characterName: 'Antiguo' }, { playerId: 'p3' }] },
      { id: 'c', members: [{ playerId: 'p1', characterId: 'ch1' }] },
    ];
    expect(memberNameUpdates(cs, nameOf).map(u => u.id)).toEqual(['b', 'c']);
    expect(memberNameUpdates(cs, nameOf)[0]!.members[0]!.characterName).toBe('Bribón');
  });
});
