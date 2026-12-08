import { describe, expect, it } from 'vitest';
import {
  BACKUP_APP, backupCounts, cleanupTargets, defaultKeptPlayers, makeBackup, matchPlayers, parseBackup, remapPlayers,
  upgradeData, type BackupData,
} from './backup';

const KNOWN = ['users', 'players', 'playerNotes', 'characters', 'groups', 'campaigns', 'sessions', 'config', 'adventures'];

describe('copias de seguridad', () => {
  it('acepta una copia de la app y rechaza otras cosas', () => {
    const b = makeBackup({ players: { p1: { name: 'Ana', active: true } } }, new Date('2026-01-02T10:00:00Z'));
    expect(parseBackup(JSON.parse(JSON.stringify(b)), KNOWN).data.players?.p1?.name).toBe('Ana');
    expect(() => parseBackup({ app: 'otra' }, KNOWN)).toThrow(/no es una copia/);
    expect(() => parseBackup({ app: BACKUP_APP, version: 99, data: {} }, KNOWN)).toThrow(/más nueva/);
    expect(() => parseBackup({ app: BACKUP_APP, version: 1, data: { cosas: {} } }, KNOWN)).toThrow(/desconocidas: cosas/);
    expect(() => parseBackup({ app: BACKUP_APP, version: 1, data: { players: { p1: 3 } } }, KNOWN)).toThrow(/dañada/);
  });

  it('cuenta documentos por colección', () => {
    expect(backupCounts({ players: { a: {}, b: {} }, sessions: {} })).toEqual({ players: 2, sessions: 0 });
  });

  it('conserva por defecto los jugadores con usuario y los masters', () => {
    const users = [{ role: 'master' as const, active: true, playerId: 'p1' }, { role: 'admin' as const, active: true }];
    const players = [
      { id: 'p1', name: 'Uno', active: true },
      { id: 'p2', name: 'Dos', active: true, isMaster: true },
      { id: 'p3', name: 'Tres', active: true },
    ];
    expect(defaultKeptPlayers(users, players)).toEqual(['p1', 'p2']);
  });

  it('al vaciar, no toca usuarios, listas ni los jugadores conservados', () => {
    const t = cleanupTargets({
      users: ['a@x'], config: ['lists'], players: ['p1', 'p2'], playerNotes: ['p1', 'p2'], characters: ['c1'],
    }, ['p1']);
    expect(t).toEqual([
      { col: 'players', id: 'p2' }, { col: 'playerNotes', id: 'p2' }, { col: 'characters', id: 'c1' },
    ]);
  });

  it('une jugadores por nombre y cambia sus ids en toda la copia', () => {
    const data: BackupData = {
      players: { old: { name: 'Xàvi  ', active: true }, p2: { name: 'Laia', active: true } },
      playerNotes: { old: { notes: '' } },
      characters: { c1: { playerId: 'old', name: 'Héroe' }, c2: { name: 'Libre' } },
      groups: { g1: { playerIds: ['old', 'p2'] } },
      campaigns: { k1: { masterId: 'old', members: [{ playerId: 'p2', characterId: 'c1' }], memberIds: ['p2'] } },
      sessions: { s1: { memberIds: ['p2', 'old'], attendance: { old: { present: true }, p2: { present: false } } } },
    };
    const map = matchPlayers(data.players!, [{ id: 'keep', name: 'xavi' }, { id: 'p2', name: 'Laia' }]);
    expect([...map]).toEqual([['old', 'keep']]);
    const r = remapPlayers(data, map);
    expect(Object.keys(r.players!)).toEqual(['keep', 'p2']);
    expect(Object.keys(r.playerNotes!)).toEqual(['keep']);
    expect(r.characters!.c1!.playerId).toBe('keep');
    expect(r.characters!.c2).toEqual({ name: 'Libre' });
    expect(r.groups!.g1!.playerIds).toEqual(['keep', 'p2']);
    expect(r.campaigns!.k1!.masterId).toBe('keep');
    expect(r.sessions!.s1!.memberIds).toEqual(['p2', 'keep']);
    expect(Object.keys(r.sessions!.s1!.attendance as object)).toEqual(['keep', 'p2']);
  });

  it('cambia también el jugador de los comentarios de valoración (y su id)', () => {
    const r = remapPlayers({
      ratingComments: { k1__old: { campaignId: 'k1', playerId: 'old', comment: 'Bien', read: false } },
      campaigns: { k1: { masterId: 'm', members: [], memberIds: [], attendedIds: ['old'] } },
    }, new Map([['old', 'keep']]));
    expect(r.ratingComments).toEqual({ k1__keep: { campaignId: 'k1', playerId: 'keep', comment: 'Bien', read: false } });
    expect(r.campaigns!.k1!.attendedIds).toEqual(['keep']);
  });
});

describe('copias antiguas (D64, D68)', () => {
  it('quita la duración, el origen y las listas', () => {
    const r = upgradeData({
      adventures: { a1: { name: 'A', duration: 'campana', origin: 'publicada', source: 'Libro' } },
      config: { lists: { adventureDurations: [] }, privacy: { adminMasterData: true } },
    });
    expect(r.adventures).toEqual({ a1: { name: 'A', source: 'Libro' } });
    expect(r.config).toEqual({ privacy: { adminMasterData: true } });
    expect(upgradeData(r)).toEqual(r);
  });

  it('quien figura en una sesión pasa a ser jugador de la partida, y la partida sabe quién ha venido', () => {
    const r = upgradeData({
      campaigns: { k1: { name: 'K', members: [{ playerId: 'p1', characterId: 'c1' }], memberIds: ['p1'] } },
      sessions: {
        s1: { campaignId: 'k1', date: '2026-01-01', status: 'played', summary: '', attendance: { p1: { present: true, characterId: 'c1' }, p2: { present: false } } },
        s2: { campaignId: 'k1', date: '2026-02-01', status: 'played', summary: '', attendance: { p2: { present: true, characterId: 'c2' } } },
        s3: { campaignId: 'k1', date: '2026-03-01', status: 'planned', summary: '', attendance: { p3: { present: true } } },
      },
    });
    expect(r.campaigns!.k1).toEqual({
      name: 'K', members: [{ playerId: 'p1', characterId: 'c1' }, { playerId: 'p2', characterId: 'c2' }, { playerId: 'p3' }],
      memberIds: ['p1', 'p2', 'p3'], attendedIds: ['p1', 'p2'],
    });
    expect(upgradeData(r)).toEqual(r);
  });
});

describe('copias antiguas (D58)', () => {
  it('pasa el contacto, las notas de aventura y de sesión al formato nuevo', () => {
    const r = upgradeData({
      playerNotes: { p1: { contact: 'ana@example.com 600 111 222', notes: 'Le gusta el terror' }, p2: { contact: '', notes: '' } },
      adventures: { a1: { name: 'A', notes: 'Preparación' }, a2: { name: 'B', notes: '' }, a3: { name: 'C' } },
      sessions: { s1: { date: '2026-01-01', notes: 'Pasó esto' }, s2: { date: '2026-01-02', notes: '' }, s3: { date: '2026-01-03', summary: 'Ya nuevo' } },
    });
    expect(r.playerNotes).toEqual({ p1: { notes: 'Le gusta el terror' }, p2: { notes: '' } });
    expect(r.playerContacts).toEqual({ p1: { email: 'ana@example.com', phone: '600 111 222' } });
    expect(r.adventures).toEqual({ a1: { name: 'A' }, a2: { name: 'B' }, a3: { name: 'C' } });
    expect(r.adventureNotes).toEqual({ a1: { notes: 'Preparación', links: [] } });
    expect(r.sessions).toEqual({
      s1: { date: '2026-01-01', summary: '' }, s2: { date: '2026-01-02', summary: '' }, s3: { date: '2026-01-03', summary: 'Ya nuevo' },
    });
    expect(r.sessionNotes).toEqual({ s1: { notes: 'Pasó esto' } });
  });

  it('no toca lo que ya está en el formato nuevo y no pisa un contacto existente', () => {
    const data: BackupData = {
      playerNotes: { p1: { notes: 'x', contact: 'otro@example.com' } },
      playerContacts: { p1: { email: 'bueno@example.com', phone: '' } },
      adventureNotes: { a1: { notes: 'antes', links: [{ url: 'https://example.com/', description: '' }] } },
      adventures: { a1: { name: 'A', notes: 'después' } },
    };
    const r = upgradeData(data);
    expect(r.playerContacts).toEqual({ p1: { email: 'bueno@example.com', phone: '' } });
    expect(r.adventureNotes!.a1).toEqual({ notes: 'antes\n\ndespués', links: [{ url: 'https://example.com/', description: '' }] });
    expect(upgradeData(r)).toEqual(r);
  });

  it('pasa las zonas de los layouts a px enteros', () => {
    const zone = { id: 'z1', field: 'f', kind: 'text', x: 10.5, y: 3, w: 20, h: 9.5, printable: true };
    const ok = { gameId: 'g', name: 'Bien', pages: [{ id: 'p1', name: 'P', width: 100, height: 100, hasImage: false, zones: [{ ...zone, x: 1, h: 9 }] }] };
    const r = upgradeData({ layouts: { l1: { gameId: 'g', name: 'L', pages: [{ ...ok.pages[0], zones: [zone] }] }, l2: ok } });
    expect((r.layouts!.l1!.pages as { zones: object[] }[])[0]!.zones[0]).toMatchObject({ x: 11, y: 3, w: 20, h: 10 });
    expect(r.layouts!.l2).toBe(ok); // los que ya estaban bien no se tocan
  });

  it('una copia de la versión 1 se lee ya en el formato nuevo', () => {
    const b = parseBackup({ app: BACKUP_APP, version: 1, data: { adventures: { a1: { name: 'A', notes: 'n' } } } }, [...KNOWN, 'adventureNotes']);
    expect(b.data.adventures!.a1).toEqual({ name: 'A' });
    expect(b.data.adventureNotes!.a1).toEqual({ notes: 'n', links: [] });
  });

  it('al vaciar conserva también el contacto de los jugadores conservados', () => {
    expect(cleanupTargets({ playerContacts: ['p1', 'p2'] }, ['p1'])).toEqual([{ col: 'playerContacts', id: 'p2' }]);
  });
});
