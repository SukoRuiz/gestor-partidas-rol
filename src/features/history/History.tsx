/* Historia de una partida y de un personaje (D62): sesiones jugadas de la más antigua a la más reciente,
 * con los personajes, el resumen, las fotos y, para quien ve los datos de master, sus notas. */
import { useEffect, useState } from 'preact/hooks';
import type { Campaign, Character, WithId } from '@/domain/types';
import { campaignHistory, characterHistory, memberCharacterName, sessionCharacters, type HistoryEntry } from '@/domain/history';
import { characterLabel } from '@/domain/characters';
import { renderMarkdown } from '@/domain/markdown';
import { fmtDate } from '@/domain/time';
import { campaignById, characterById, db, hasMasterData, isStaff, sessions } from '@/app/state';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Empty, MaybeLink } from '@/ui/bits';
import { TextInput } from '@/ui/form';
import { errorText, run, toast } from '@/ui/feedback';
import { PhotoGrid } from './Photos';

/** Notas de master de todas las sesiones (solo si se pueden ver; si no, vacío). */
function useAllSessionNotes(): Record<string, string> {
  const [all, setAll] = useState<Record<string, string>>({});
  const can = hasMasterData.value;
  useEffect(() => {
    if (!can) { setAll({}); return; }
    return db().repos.sessionNotes.watch(l => setAll(Object.fromEntries(l.map(d => [d.id, d.notes ?? '']))), () => setAll({}));
  }, [can]);
  return all;
}

/** Nombre de un personaje: su ficha si se puede leer; si no, la copia de la partida. */
const characterName = (c: WithId<Campaign> | null, id: string) => {
  const ch = characterById(id);
  return ch ? characterLabel(ch) : memberCharacterName(c, id);
};

function Entry({ e, c, notes, highlight }: { e: HistoryEntry; c: WithId<Campaign> | null; notes?: string; highlight?: string }) {
  const s = e.session;
  const chars = sessionCharacters(s, id => characterName(c, id));
  const label = `Sesión ${e.number}${s.title ? ` · ${s.title}` : ''}`;
  return (
    <article class="hentry" aria-label={label}>
      <header class="hentry-head">
        <span class="hentry-num">{e.number}</span>
        <div class="grow">
          <h3>{s.title || `Sesión ${e.number}`}</h3>
          <div class="muted small">{fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{s.title ? ` · Sesión ${e.number}` : ''}</div>
        </div>
      </header>
      {chars.length > 0 && (
        <p class="hentry-chars small">
          <Icon name="players" size={14} />{' '}
          {chars.map((n, i) => <span key={n}>{i > 0 && ', '}{n === highlight ? <b>{n}</b> : n}</span>)}
        </p>
      )}
      {s.summary?.trim()
        ? <div class="md hentry-text" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.summary) }} />
        : <p class="muted small">Sin resumen.</p>}
      <PhotoGrid ids={s.photos ?? []} label={label} />
      {notes?.trim() && (
        <div class="hentry-secret">
          <div class="field-label"><Icon name="lock" size={14} /> Notas de master</div>
          <div class="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(notes) }} />
        </div>
      )}
    </article>
  );
}

/** Pestaña «Historia» de una partida. */
export function CampaignHistory({ c }: { c: WithId<Campaign> }) {
  const notes = useAllSessionNotes();
  const list = campaignHistory(sessions.value, c.id);
  if (!list.length) {
    return <div class="panel"><Empty icon="campaigns" title="Aún no hay historia">Aquí aparecerán las sesiones jugadas, con su resumen y sus fotos.</Empty></div>;
  }
  return (
    <div class="history">
      {list.map(e => <Entry key={e.session.id} e={e} c={c} notes={notes[e.session.id]} />)}
    </div>
  );
}

/** Pestaña «Historia» de una ficha: las notas de master del personaje y las sesiones en las que estuvo. */
export function CharacterHistoryView({ ch }: { ch: WithId<Character> }) {
  const notes = useAllSessionNotes();
  const groups = characterHistory(sessions.value, ch.id);
  const name = characterLabel(ch);
  return (
    <div class="stack">
      <CharacterNotes id={ch.id} />
      {groups.length === 0 ? (
        <div class="panel"><Empty icon="campaigns" title="Aún no ha jugado ninguna sesión">Aquí aparecerán las sesiones en las que ha estado este personaje.</Empty></div>
      ) : groups.map(gr => {
        const c = campaignById(gr.campaignId);
        return (
          <section key={gr.campaignId} class="stack">
            <h2 class="section-title"><Icon name="campaigns" />
              <MaybeLink to={c ? href('partidas', c.id, 'historia') : null}>{c?.name ?? 'Partida'}</MaybeLink>
              <span class="muted small">· {gr.entries.length} {gr.entries.length === 1 ? 'sesión' : 'sesiones'}</span>
            </h2>
            <div class="history">
              {gr.entries.map(e => <Entry key={e.session.id} e={e} c={c} notes={notes[e.session.id]} highlight={name} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Notas de master del personaje (antes en una ventana de la ficha): se escriben aquí directamente. */
function CharacterNotes({ id }: { id: string }) {
  const can = hasMasterData.value;
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => {
    setNotes(null);
    if (!can) return;
    return db().repos.characterNotes.watchOne(id, d => setNotes(d?.notes ?? ''), e => toast(errorText(e), 'error'));
  }, [id, can]);
  if (!can) return isStaff.value ? <p class="muted small"><Icon name="lock" size={14} /> Las notas de master del personaje solo las ven los masters.</p> : null;
  return (
    <section class="panel panel-secret">
      <h2><Icon name="lock" />Notas de master</h2>
      <p class="muted small" style={{ marginTop: '0' }}>Solo las ven los masters; el jugador no puede leerlas. Se guardan al salir del cuadro.</p>
      {notes === null ? <p class="muted">Cargando…</p> : (
        <TextInput multiline rows={6} value={notes} ariaLabel="Notas de master del personaje" placeholder="Secretos, ganchos, lo que el jugador no sabe…"
          onCommit={v => run(() => db().repos.characterNotes.set(id, { notes: v }), 'Notas guardadas')} />
      )}
    </section>
  );
}
