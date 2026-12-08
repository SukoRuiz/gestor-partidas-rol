/* Aventuras de un juego (pestaña del juego): la misma lista que la sección Aventuras, solo con las de ese
 * juego. Cada aventura y campaña se abre en su pantalla, con «Volver» a esta pestaña. */
import type { Game, WithId } from '@/domain/types';
import { AdventureList } from './AdventuresSection';

export function AdventuresTab({ game }: { game: WithId<Game> }) {
  return <AdventureList gameId={game.id} />;
}
