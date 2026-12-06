import { describe, expect, it } from 'vitest';
import { cleanLinks, cleanUrl, linkTitle, splitContact } from './privacy';
import { assignableRoles, canManageUser, canSeeMasterData, canToggleMasterAccess } from './roles';

describe('contacto y enlaces', () => {
  it('separa un contacto antiguo en correo y teléfono', () => {
    expect(splitContact('Ana@Example.com, 600 111 222')).toEqual({ email: 'ana@example.com', phone: '600 111 222' });
    expect(splitContact('600111222')).toEqual({ email: '', phone: '600111222' });
    expect(splitContact('ana@example.com')).toEqual({ email: 'ana@example.com', phone: '' });
    expect(splitContact('')).toEqual({ email: '', phone: '' });
  });

  it('solo admite enlaces web (http y https)', () => {
    expect(cleanUrl('docs.google.com/document/d/abc')).toBe('https://docs.google.com/document/d/abc');
    expect(cleanUrl(' https://www.example.com/x ')).toBe('https://www.example.com/x');
    expect(cleanUrl('http://example.com')).toBe('http://example.com/');
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('file:///c:/secreto.txt')).toBeNull();
    expect(cleanUrl('hola')).toBeNull();
    expect(cleanUrl('')).toBeNull();
  });

  it('limpia la lista de enlaces y les da un título', () => {
    const l = cleanLinks([
      { url: 'example.com/a', description: ' Mapa ' }, { url: 'https://example.com/a', description: 'repetido' },
      { url: 'javascript:x', description: 'malo' }, { url: '', description: 'vacío' },
    ]);
    expect(l).toEqual([{ url: 'https://example.com/a', description: 'Mapa' }]);
    expect(linkTitle({ url: 'https://www.example.com/x', description: '' })).toBe('example.com');
  });
});

describe('roles (D58)', () => {
  it('datos privados de master: masters, y admins con acceso dado por un master', () => {
    expect(canSeeMasterData({ role: 'master', active: true })).toBe(true);
    expect(canSeeMasterData({ role: 'admin', active: true })).toBe(false);
    expect(canSeeMasterData({ role: 'admin', active: true, masterDataAccess: true })).toBe(true);
    expect(canSeeMasterData({ role: 'player', active: true, masterDataAccess: true })).toBe(false);
    expect(canSeeMasterData({ role: 'master', active: false })).toBe(false);
  });

  it('el master gestiona masters y jugadores, no a los admin ni a sí mismo', () => {
    expect(assignableRoles('master')).toEqual(['master', 'player']);
    expect(assignableRoles('admin')).toEqual(['admin', 'master', 'player']);
    expect(assignableRoles('player')).toEqual([]);
    expect(canManageUser('master', 'm@x', { id: 'j@x', role: 'player' })).toBe(true);
    expect(canManageUser('master', 'm@x', { id: 'm2@x', role: 'master' })).toBe(true);
    expect(canManageUser('master', 'm@x', { id: 'a@x', role: 'admin' })).toBe(false);
    expect(canManageUser('master', 'm@x', { id: 'm@x', role: 'master' })).toBe(false);
    expect(canManageUser('admin', 'a@x', { id: 'a2@x', role: 'admin' })).toBe(true);
    expect(canManageUser('admin', 'a@x', { id: 'a@x', role: 'admin' })).toBe(false);
  });

  it('el acceso del admin a los datos de master lo da un master; el admin solo lo quita', () => {
    expect(canToggleMasterAccess('master', { role: 'admin' })).toBe(true);
    expect(canToggleMasterAccess('admin', { role: 'admin' })).toBe(false);
    expect(canToggleMasterAccess('admin', { role: 'admin', masterDataAccess: true })).toBe(true);
    expect(canToggleMasterAccess('master', { role: 'player' })).toBe(false);
  });
});
