/* Mantiene al día la copia del nombre de los personajes en las partidas (campaigns.members[].characterName).
 * Un jugador puede cambiar el nombre de su ficha pero no escribir en la partida: lo corrige la sesión de
 * un admin o master en cuanto ve la diferencia. */
import { effect } from '@preact/signals';
import { memberNameUpdates } from '@/domain/campaigns';
import { characterLabel } from '@/domain/characters';
import { campaigns, characterById, db, isStaff, loaded } from '@/app/state';

let busy = false;

/** Empieza a vigilar; devuelve la función para parar. */
export function startMemberNameSync(): () => void {
  return effect(() => {
    if (!isStaff.value || !loaded.value.campaigns || !loaded.value.characters) return;
    const ups = memberNameUpdates(campaigns.value, id => { const ch = characterById(id); return ch ? characterLabel(ch) : null; });
    if (!ups.length || busy) return;
    busy = true;
    void db().batch(ups.map(u => ({ op: 'update' as const, col: 'campaigns' as const, id: u.id, data: { members: u.members } })))
      .catch(() => { /* se reintenta con el siguiente cambio */ })
      .finally(() => { busy = false; });
  });
}
