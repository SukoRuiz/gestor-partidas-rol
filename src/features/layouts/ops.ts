/* Operaciones con layouts (crear, duplicar, borrar) que tocan varios documentos. */
import type { Game, Layout, WithId } from '@/domain/types';
import { imageKey } from '@/domain/layouts';
import type { BatchOp } from '@/data';
import { campaigns, db } from '@/app/state';
import { loadPageImage, setCachedPageImage } from '@/sheet/common';

/** Crea un layout vacío; si el juego no tiene layout por defecto, pasa a serlo. */
export async function createLayout(game: WithId<Game>, name = 'Nuevo layout'): Promise<string> {
  const r = db().repos;
  const id = await r.layouts.create({ gameId: game.id, name, paper: 'A4', pages: [] });
  if (!game.defaultLayoutId) await r.games.update(game.id, { defaultLayoutId: id });
  return id;
}

/** Copia un layout con sus imágenes. */
export async function duplicateLayout(l: WithId<Layout>): Promise<string> {
  const r = db().repos;
  const id = r.layouts.newId();
  const { id: _old, createdAt: _c, updatedAt: _u, updatedBy: _b, ...data } = l;
  const ops: BatchOp[] = [];
  for (const p of l.pages) {
    if (!p.hasImage) continue;
    const img = await loadPageImage(l.id, p.id);
    if (img) {
      ops.push({ op: 'set', col: 'layoutImages', id: imageKey(id, p.id), data: { image: img } });
      setCachedPageImage(id, p.id, img);
    }
  }
  // las imágenes primero (cada una puede pesar casi 1 MB: van de una en una)
  for (const o of ops) await db().batch([o]);
  await r.layouts.set(id, { ...data, name: `${l.name} (copia)` });
  return id;
}

/** Borra un layout y sus imágenes; si era el de por defecto del juego, el juego se queda sin él. */
export async function deleteLayout(l: WithId<Layout>, game: WithId<Game> | null) {
  const ops: BatchOp[] = l.pages.filter(p => p.hasImage).map(p => ({ op: 'delete', col: 'layoutImages', id: imageKey(l.id, p.id) }));
  ops.push({ op: 'delete', col: 'layouts', id: l.id });
  if (game?.defaultLayoutId === l.id) ops.push({ op: 'update', col: 'games', id: game.id, data: { defaultLayoutId: undefined } });
  // las partidas que lo usaban pasan al layout por defecto del juego
  for (const c of campaigns.value.filter(x => x.layoutId === l.id)) ops.push({ op: 'update', col: 'campaigns', id: c.id, data: { layoutId: undefined } });
  await db().batch(ops);
}
