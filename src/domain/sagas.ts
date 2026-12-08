/* Campañas (en el código «sagas», porque `campaigns` son las partidas) y arcos narrativos (D64).
 *
 * Una campaña agrupa aventuras de un juego, en orden; si tiene arcos, las aventuras van dentro de su arco.
 * Cada aventura se juega en partidas (un grupo jugando esa aventura). */
import type { Adventure, Arc, Campaign, Saga, Session, WithId } from './types';
import { realMin } from './campaigns';
import { slugify, uniqueKey } from './text';

type Data<T> = Omit<T, 'createdAt' | 'updatedAt' | 'updatedBy'>;

export function newSaga(gameId: string, name: string, hasArcs = false): Data<Saga> {
  return { gameId, name: name.trim(), description: '', source: '', hasArcs, arcs: [] };
}

/** Arco nuevo con id estable a partir de su nombre. */
export function newArc(name: string, arcs: Arc[]): Arc {
  const n = name.trim();
  return { id: uniqueKey(slugify(n) || 'arco', arcs.map(a => a.id)), name: n, description: '' };
}

/** Mueve un elemento de una lista una posición (arriba −1, abajo +1). */
export function moveItem<T extends { id: string }>(list: T[], id: string, dir: -1 | 1): T[] {
  const i = list.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

const byOrder = (a: Pick<Adventure, 'order' | 'name'>, b: Pick<Adventure, 'order' | 'name'>) =>
  (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

export interface SagaBlock<A> {
  /** null = sin arco (campaña sin arcos, o aventuras cuyo arco ya no existe). */
  arc: Arc | null;
  adventures: A[];
}

/**
 * Estructura de una campaña: sus arcos en orden con sus aventuras (en orden). Sin arcos, un solo bloque.
 * Con arcos, las aventuras sin arco válido van en un bloque final «sin arco» (solo si hay alguna).
 */
export function sagaStructure<A extends WithId<Adventure>>(saga: WithId<Saga>, adventures: A[]): SagaBlock<A>[] {
  const mine = adventures.filter(a => a.sagaId === saga.id).sort(byOrder);
  if (!saga.hasArcs) return [{ arc: null, adventures: mine }];
  const ids = new Set(saga.arcs.map(a => a.id));
  const out: SagaBlock<A>[] = saga.arcs.map(arc => ({ arc, adventures: mine.filter(a => a.arcId === arc.id) }));
  const loose = mine.filter(a => !a.arcId || !ids.has(a.arcId));
  if (loose.length) out.push({ arc: null, adventures: loose });
  return out;
}

/** Aventuras de una campaña en el orden en que se juegan (arco a arco). */
export const sagaOrder = <A extends WithId<Adventure>>(saga: WithId<Saga>, adventures: A[]): A[] =>
  sagaStructure(saga, adventures).flatMap(b => b.adventures);

/** La aventura que va después de esta en su campaña (null si es la última o no está en ninguna). */
export function nextAdventure<A extends WithId<Adventure>>(saga: WithId<Saga> | null | undefined, adventures: A[], currentId: string): A | null {
  if (!saga) return null;
  const list = sagaOrder(saga, adventures);
  const i = list.findIndex(a => a.id === currentId);
  return i >= 0 ? list[i + 1] ?? null : null;
}

/** Orden para una aventura que se añade al final de un bloque (arco o campaña sin arcos). */
export const nextOrder = (block: Pick<Adventure, 'order'>[]): number =>
  block.reduce((m, a) => Math.max(m, a.order ?? 0), 0) + 1;

/** Nuevos órdenes (1, 2, 3…) de un bloque tras mover una aventura; solo los que cambian. */
export function reorder(block: WithId<Pick<Adventure, 'order' | 'name'>>[], id: string, dir: -1 | 1): { id: string; order: number }[] {
  const moved = moveItem([...block].sort(byOrder), id, dir);
  return moved.map((a, i) => ({ id: a.id, order: i + 1 })).filter((x, i) => moved[i]!.order !== x.order);
}

export interface HoursCheck {
  /** Total estimado de la campaña (null si no se ha puesto). */
  total: number | null;
  /** Suma de las horas previstas de sus aventuras. */
  sum: number;
  /** Aventuras sin horas previstas. */
  missing: number;
  /** ¿Cuadra la suma con el total? (null si no hay total o ninguna aventura tiene horas). */
  matches: boolean | null;
}

/** Comprueba que la suma de horas de las aventuras es el total de la campaña (D64). */
export function hoursCheck(saga: Pick<Saga, 'plannedHours'>, adventures: Pick<Adventure, 'plannedHours'>[]): HoursCheck {
  const withHours = adventures.filter(a => a.plannedHours != null && a.plannedHours > 0);
  const sum = Math.round(withHours.reduce((s, a) => s + a.plannedHours!, 0) * 100) / 100;
  const total = saga.plannedHours != null && saga.plannedHours > 0 ? saga.plannedHours : null;
  return {
    total, sum, missing: adventures.length - withHours.length,
    matches: total == null || !withHours.length ? null : Math.abs(total - sum) < 0.01,
  };
}

export interface SagaGroupProgress {
  /** Grupo ('' = sin grupo). */
  groupId: string;
  /** Minutos jugados en las partidas de la campaña. */
  real: number;
  /** Partidas de la campaña de ese grupo. */
  campaigns: WithId<Campaign>[];
  /** Aventura que se juega ahora (la de la partida activa más avanzada en la campaña) o la última jugada. */
  currentAdventureId: string | null;
}

/**
 * Avance de una campaña por grupo (varios grupos pueden jugar la misma campaña): horas jugadas en las
 * partidas de sus aventuras y por qué aventura van.
 */
export function sagaProgress(
  saga: WithId<Saga>, adventures: WithId<Adventure>[], campaigns: WithId<Campaign>[], sessions: Session[],
): SagaGroupProgress[] {
  const order = sagaOrder(saga, adventures).map(a => a.id);
  const mine = campaigns.filter(c => order.includes(c.adventureId));
  const groups = new Map<string, WithId<Campaign>[]>();
  for (const c of mine) groups.set(c.groupId || '', [...(groups.get(c.groupId || '') ?? []), c]);
  return [...groups].map(([groupId, cs]) => {
    const ids = new Set(cs.map(c => c.id));
    const real = sessions.filter(s => ids.has(s.campaignId) && s.status === 'played').reduce((m, s) => m + (realMin(s) ?? 0), 0);
    const pos = (c: WithId<Campaign>) => order.indexOf(c.adventureId);
    const active = cs.filter(c => c.status !== 'finished').sort((a, b) => pos(b) - pos(a))[0];
    const latest = [...cs].sort((a, b) => pos(b) - pos(a))[0];
    return { groupId, real, campaigns: cs, currentAdventureId: (active ?? latest)?.adventureId ?? null };
  }).sort((a, b) => b.real - a.real);
}

export type Placement = Pick<Adventure, 'sagaId' | 'arcId' | 'order'>;

/**
 * Cambios para poner una aventura en una campaña (y arco) o sacarla (sin `saga`: pasa a independiente).
 * Si cambia de sitio, va al final de su nuevo bloque; si no, conserva su orden. El arco solo vale si la
 * campaña tiene arcos y existe. Las claves con `undefined` se quitan al guardar.
 */
export function placePatch(
  adv: WithId<Pick<Adventure, 'sagaId' | 'arcId' | 'order'>>, saga: WithId<Saga> | null, arcId: string | undefined,
  adventures: WithId<Pick<Adventure, 'sagaId' | 'arcId' | 'order'>>[],
): Placement {
  if (!saga) return { sagaId: undefined, arcId: undefined, order: undefined };
  const arc = saga.hasArcs && arcId && saga.arcs.some(a => a.id === arcId) ? arcId : undefined;
  const moved = adv.sagaId !== saga.id || (adv.arcId ?? '') !== (arc ?? '') || adv.order == null;
  const block = adventures.filter(a => a.id !== adv.id && a.sagaId === saga.id && (!saga.hasArcs || a.arcId === arc));
  return { sagaId: saga.id, arcId: arc, order: moved ? nextOrder(block) : adv.order };
}

/** Campaña y arco de una aventura (para mostrar «Campaña › Arco»). */
export function adventurePath(adv: Pick<Adventure, 'sagaId' | 'arcId'> | null | undefined, sagaOf: (id: string) => WithId<Saga> | null) {
  const saga = adv?.sagaId ? sagaOf(adv.sagaId) : null;
  const arc = saga?.hasArcs && adv?.arcId ? saga.arcs.find(a => a.id === adv.arcId) ?? null : null;
  return { saga, arc };
}
