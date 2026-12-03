/* Masters: los jugadores marcados como master son los que se proponen para dirigir. */
import type { Player, WithId } from '@/domain/types';
import { byName } from '@/domain/text';
import { me, playerById, players } from '@/app/state';

/** Opciones para elegir master: los masters activos (y el actual, aunque ya no lo sea). */
export function masterOptions(current = ''): WithId<Player>[] {
  const list = players.value.filter(p => (p.isMaster && p.active) || p.id === current);
  return list.sort(byName);
}

/** Master que se propone en una partida nueva: el jugador del usuario si es master; si no, el único master. */
export function defaultMaster(): string {
  const mine = me.value?.playerId ? playerById(me.value.playerId) : null;
  if (mine?.isMaster) return mine.id;
  const all = masterOptions();
  return all.length === 1 ? all[0]!.id : '';
}
