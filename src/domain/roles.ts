/* Roles de usuario (docs/04-roles-permisos.md). Lo mismo lo hacen cumplir las reglas de Firestore. */
import type { AppUser, Role } from './types';

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', master: 'Master', player: 'Jugador' };

export const ROLE_HELP: Record<Role, string> = {
  admin: 'Desarrollo y soporte: todo salvo los datos privados de los masters (si un master no le da acceso)',
  master: 'Todo: juegos, partidas, usuarios (salvo los admin) y los datos privados de master',
  player: 'Solo sus fichas, partidas y sesiones, y sus datos de contacto',
};

export const ROLES: Role[] = ['admin', 'master', 'player'];

/** ¿Puede ver y escribir los datos privados de master (notas, enlaces de aventuras)? (D58) */
export function canSeeMasterData(u: Pick<AppUser, 'role' | 'active' | 'masterDataAccess'> | null | undefined): boolean {
  if (!u?.active) return false;
  return u.role === 'master' || (u.role === 'admin' && u.masterDataAccess === true);
}

/** Roles que puede dar quien gestiona usuarios: el admin, todos; el master, master y jugador. */
export function assignableRoles(myRole: Role | null | undefined): Role[] {
  if (myRole === 'admin') return ROLES;
  if (myRole === 'master') return ['master', 'player'];
  return [];
}

/**
 * ¿Puede cambiar a este usuario (rol, jugador, activo, baja)? Nadie se cambia a sí mismo; el master no
 * toca a los admin.
 */
export function canManageUser(myRole: Role | null | undefined, myEmail: string, target: { id: string; role: Role }): boolean {
  if (target.id === myEmail) return false;
  if (myRole === 'admin') return true;
  return myRole === 'master' && target.role !== 'admin';
}

/**
 * ¿Puede cambiar el acceso a los datos de master de este usuario? Solo se usa en los admin: un master lo
 * activa o lo quita; un admin solo puede quitarlo (a sí mismo o a otro admin).
 */
export function canToggleMasterAccess(myRole: Role | null | undefined, target: Pick<AppUser, 'role' | 'masterDataAccess'>): boolean {
  if (target.role !== 'admin') return false;
  if (myRole === 'master') return true;
  return myRole === 'admin' && target.masterDataAccess === true;
}
