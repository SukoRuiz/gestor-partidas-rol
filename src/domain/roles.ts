/* Roles de usuario (docs/04-roles-permisos.md). */
import type { Role } from './types';

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', master: 'Master', player: 'Jugador' };

export const ROLE_HELP: Record<Role, string> = {
  admin: 'Todo, incluida la gestión de usuarios',
  master: 'Todo salvo usuarios',
  player: 'Solo sus fichas, partidas y sesiones',
};

export const ROLES: Role[] = ['admin', 'master', 'player'];
