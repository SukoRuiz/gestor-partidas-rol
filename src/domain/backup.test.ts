import { describe, expect, it } from 'vitest';
import {
  BACKUP_APP, backupCounts, cleanupTargets, defaultKeptPlayers, makeBackup, matchPlayers, missingOptions, parseBackup, remapPlayers,
  type BackupData,
} from './backup';
import { DEFAULT_LISTS } from './lists';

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
      playerNotes: { old: { contact: 'x', notes: '' } },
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

  it('añade a las listas las opciones que usan las aventuras y faltan', () => {
    const lists = { adventureDurations: [{ id: 'one-shot', label: 'One-shot' }], adventureOrigins: DEFAULT_LISTS.adventureOrigins };
    const r = missingOptions(lists, { a1: { duration: 'campana', origin: 'publicada' }, a2: { duration: 'rara', origin: '' } });
    expect(r?.adventureDurations).toEqual([
      { id: 'one-shot', label: 'One-shot' }, { id: 'campana', label: 'Campaña' }, { id: 'rara', label: 'rara' },
    ]);
    expect(r?.adventureOrigins).toEqual(DEFAULT_LISTS.adventureOrigins);
    expect(missingOptions(DEFAULT_LISTS, { a1: { duration: 'campana', origin: 'publicada' } })).toBeNull();
  });
});
