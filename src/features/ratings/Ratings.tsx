/* Valoración de las partidas (D67).
 *
 * El jugador que vino a alguna sesión de una partida terminada pone una nota del 1 al 10 (anónima: solo la ve
 * él; el master ve la media y cuántos han votado) y, si quiere, un comentario para el master (con su nombre).
 * Votar es opcional: «Votar en otro momento» la quita de las pendientes del inicio. */
import type { Campaign, Rating, WithId } from '@/domain/types';
import { SCORES, average, canRate, nextTotals, ratingId, unreadComments } from '@/domain/ratings';
import { fmtNum, plural } from '@/domain/time';
import { db, hasMasterData, loaded, me, myRatings, playerName, ratingComments, ratingTotals } from '@/app/state';
import { href } from '@/app/router';
import type { BatchOp } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, Loading } from '@/ui/bits';
import { TextInput } from '@/ui/form';
import { done, run } from '@/ui/feedback';

/** Mi nota de una partida (si existe). */
export const myRating = (campaignId: string) => myRatings.value.find(r => r.campaignId === campaignId);

/**
 * Lote para cambiar mi nota (0 = sin nota) y dejarla o no para otro momento. La suma de la partida se
 * pone al día sin leerla (sumar y restar), que es lo que comprueban las reglas.
 */
function voteOps(c: WithId<Campaign>, playerId: string, before: Pick<Rating, 'score'> | undefined, score: number, dismissed: boolean): BatchOp[] {
  const prev = before?.score ?? 0;
  const delta = nextTotals({ sum: 0, count: 0 }, prev, score);
  return [
    { op: 'set', col: 'ratings', id: ratingId(c.id, playerId), data: { campaignId: c.id, playerId, score, dismissed } },
    ...(delta.sum || delta.count ? [{ op: 'increment' as const, col: 'ratingTotals' as const, id: c.id, data: delta }] : []),
  ];
}

/** Votar (o quitar la nota con 0). */
export function vote(c: WithId<Campaign>, score: number): Promise<boolean> {
  const pid = me.value?.playerId;
  if (!pid) return Promise.resolve(false);
  return done(() => db().batch(voteOps(c, pid, myRating(c.id), score, false)), score ? 'Nota guardada' : 'Nota quitada');
}

/** «Votar en otro momento»: sale de las pendientes; se puede votar después desde la partida. */
export function later(c: WithId<Campaign>): Promise<boolean> {
  const pid = me.value?.playerId;
  const r = myRating(c.id);
  if (!pid) return Promise.resolve(false);
  return done(() => db().batch(voteOps(c, pid, r, r?.score ?? 0, true)), 'La tienes en la partida para cuando quieras');
}

/** Guarda mi comentario para el master (vuelve a «sin leer»). */
function saveComment(c: WithId<Campaign>, comment: string) {
  const pid = me.value?.playerId;
  if (!pid) return;
  void run(() => db().repos.ratingComments.set(ratingId(c.id, pid), { campaignId: c.id, playerId: pid, comment, read: false }),
    comment.trim() ? 'Comentario enviado al master' : 'Comentario quitado');
}

/**
 * Lo que ve el jugador. `compact`: aviso en la cabecera de la partida, solo si aún está pendiente.
 */
export function MyRating({ c, compact }: { c: WithId<Campaign>; compact?: boolean }) {
  const pid = me.value?.playerId;
  if (!canRate(c, pid)) return null;
  if (!loaded.value.ratings) return compact ? null : <Loading />;
  const r = myRating(c.id);
  const score = r?.score ?? 0;
  if (compact) {
    if (score || r?.dismissed) return null;
    return (
      <p class="notice row wrap" role="status" style={{ gap: 'var(--sp-3)' }}>
        <span class="grow"><Icon name="star" size={16} /> La partida ha terminado. ¿Qué nota le pones?</span>
        <a class="btn btn-sm btn-primary" href={href('partidas', c.id, 'valoracion')}>Valorar</a>
        <button class="btn btn-sm" onClick={() => void later(c)}>Votar en otro momento</button>
      </p>
    );
  }
  const comment = ratingComments.value.find(x => x.campaignId === c.id && x.playerId === pid);
  return (
    <section class="panel">
      <h2>Tu valoración</h2>
      <p class="muted small">Tu nota es anónima: el master solo ve la media y cuántos habéis votado. Puedes cambiarla cuando quieras.</p>
      <div class="score-pick" role="group" aria-label="Nota del 1 al 10">
        {SCORES.map(n => (
          <button key={n} class={n === score ? 'on' : ''} aria-pressed={n === score} onClick={() => void vote(c, n === score ? 0 : n)}>{n}</button>
        ))}
      </div>
      <p class="muted small">
        {score ? <>Tu nota: <b>{score}</b>. Vuelve a pulsarla para quitarla.</> : r?.dismissed ? 'Sin nota: la has dejado para otro momento.' : 'Aún sin nota.'}
        {!score && !r?.dismissed && <> <button class="btn btn-sm" onClick={() => void later(c)}>Votar en otro momento</button></>}
      </p>
      <h3>Comentario para el master</h3>
      <p class="muted small">Este sí lleva tu nombre. Solo lo leéis tú y el master.</p>
      <TextInput multiline rows={4} value={comment?.comment ?? ''} placeholder="Qué te ha gustado, qué cambiarías…"
        ariaLabel="Comentario para el master" onCommit={v => saveComment(c, v)} />
      {comment?.comment.trim() && <p class="muted small">{comment.read ? 'El master ya lo ha leído.' : 'El master aún no lo ha leído.'}</p>}
    </section>
  );
}

/** Media y número de votos de una partida (para quien ve los datos de master). */
export function totalsOf(campaignId: string) {
  const t = ratingTotals.value.find(x => x.id === campaignId);
  return { avg: average(t), count: t?.count ?? 0 };
}

/** Comentarios de una partida, ordenados por jugador. */
const commentsOf = (campaignId: string) =>
  ratingComments.value.filter(x => x.campaignId === campaignId && x.comment.trim()).sort((a, b) => playerName(a.playerId).localeCompare(playerName(b.playerId), 'es'));

/** Chip de la cabecera: media, votos y comentarios sin leer (solo quien ve los datos de master). */
export function RatingChip({ c }: { c: WithId<Campaign> }) {
  if (!hasMasterData.value || c.status !== 'finished') return null;
  const { avg, count } = totalsOf(c.id);
  const unread = unreadComments(ratingComments.value.filter(x => x.campaignId === c.id)).length;
  if (!count && !unread) return null;
  return (
    <a class="chip" href={href('partidas', c.id, 'valoracion')} title="Valoración de la partida">
      <Icon name="star" size={14} />{count ? `${fmtNum(avg)} (${count})` : 'Sin notas'}
      {unread > 0 && <> · <Icon name="chat" size={14} />{unread}</>}
    </a>
  );
}

/** Lo que ve el master: media, votos y comentarios (con nombre). */
export function CampaignRatings({ c }: { c: WithId<Campaign> }) {
  if (!loaded.value.ratings) return <Loading />;
  const { avg, count } = totalsOf(c.id);
  const voters = (c.attendedIds ?? []).length;
  const comments = commentsOf(c.id);
  const unread = unreadComments(comments);
  const markRead = (ids: string[]) => void run(() => db().batch(ids.map(id => ({ op: 'update' as const, col: 'ratingComments' as const, id, data: { read: true } }))));
  return (
    <>
      {c.status !== 'finished' && <p class="notice">Los jugadores pueden valorar la partida cuando esté terminada.</p>}
      <section class="panel">
        <h2>Nota de la partida</h2>
        <div class="row wrap" style={{ gap: 'var(--sp-6)' }}>
          <div class="kpi"><small>Nota media</small><b>{fmtNum(avg)}</b></div>
          <div class="kpi"><small>Votos</small><b>{count} <span class="muted kpi-of">de {plural(voters, 'jugador', 'jugadores')}</span></b></div>
        </div>
        <p class="muted small">Las notas son anónimas: se ve la media, no quién ha puesto cada una.</p>
      </section>
      <section class="panel">
        <div class="row wrap">
          <h2 class="grow">Comentarios para el master</h2>
          {unread.length > 0 && <button class="btn btn-sm" onClick={() => markRead(unread.map(x => x.id))}><Icon name="check" size={16} />Marcar todos como leídos</button>}
        </div>
        {!comments.length && <Empty icon="chat" title="Sin comentarios" />}
        {comments.map(x => (
          <article key={x.id} class={`char-note ${x.read ? '' : 'unread'}`}>
            <div class="row wrap">
              <b class="grow">{playerName(x.playerId)}</b>
              {!x.read && <Chip tone="ok">Nuevo</Chip>}
              {!x.read && <button class="btn btn-sm" onClick={() => markRead([x.id])}>Marcar como leído</button>}
            </div>
            <p class="pre">{x.comment}</p>
          </article>
        ))}
      </section>
    </>
  );
}
