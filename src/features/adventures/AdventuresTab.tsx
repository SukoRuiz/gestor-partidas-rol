/* Aventuras de un juego (pestaña del juego) y ventana para crear o cambiar una aventura: datos, campaña y
 * arco (D64), y las notas y enlaces privados del master. */
import { useEffect, useState } from 'preact/hooks';
import type { Adventure, AdventureLink, AdventureNotes, Game, WithId } from '@/domain/types';
import { newAdventure } from '@/domain/campaigns';
import { nextOrder } from '@/domain/sagas';
import { parseNumber } from '@/domain/time';
import { adventures, db, gameById, games, hasMasterData, sagaById, sagas } from '@/app/state';
import { cleanLinks, cleanUrl, linkTitle } from '@/domain/privacy';
import { href } from '@/app/router';
import type { BatchOp, Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { IconButton, ModalClose } from '@/ui/bits';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { campaignsOfAdventure } from '@/features/campaigns/ops';
import { AdventureList } from './AdventuresSection';

export function AdventuresTab({ game }: { game: WithId<Game> }) {
  return <AdventureList gameId={game.id} />;
}

/** Notas y enlaces de una aventura (null = cargando; vacío si no se pueden ver). */
function useAdventureNotes(id: string | null): AdventureNotes | null {
  const [n, setN] = useState<AdventureNotes | null>(null);
  const can = hasMasterData.value;
  useEffect(() => {
    if (!can || !id) { setN({ notes: '', links: [] }); return; }
    return db().repos.adventureNotes.watchOne(id, d => setN({ notes: d?.notes ?? '', links: d?.links ?? [] }), e => toast(errorText(e), 'error'));
  }, [id, can]);
  return n;
}

/**
 * Crear o cambiar una aventura. `place`: campaña (y arco) donde se crea una nueva. `chooseGame`: se puede
 * elegir el juego (aventura nueva desde la sección Aventuras).
 */
export function AdventureDialog({ game: initialGame, adventure, onClose, onCreated, place, chooseGame }: {
  game: WithId<Game>; adventure: WithId<Adventure> | null; onClose: () => void; onCreated?: (id: string) => void;
  place?: { sagaId: string; arcId?: string }; chooseGame?: boolean;
}) {
  const [d, setD] = useState<Data<Adventure>>(() => {
    if (!adventure) return newAdventure(initialGame.id, '', undefined, place ? { ...place, order: undefined } : {});
    const { id: _i, createdAt: _c, updatedAt: _u, updatedBy: _b, ...rest } = adventure;
    const { duration: _d, origin: _o, ...clean } = rest as Data<Adventure> & { duration?: string; origin?: string };
    return clean;
  });
  const set = (patch: Partial<Data<Adventure>>) => setD(x => ({ ...x, ...patch }));
  const game = gameById(d.gameId) ?? initialGame;
  const gameSagas = sagas.value.filter(s => s.gameId === d.gameId);
  const saga = d.sagaId ? sagaById(d.sagaId) : null;
  const setSaga = (sagaId: string) => {
    const s = sagaId ? sagaById(sagaId) : null;
    set({ sagaId: sagaId || undefined, arcId: s?.hasArcs ? s.arcs.at(-1)?.id : undefined });
  };
  // horas como texto mientras se escriben (para poder poner "12,5")
  const [hours, setHours] = useState(d.plannedHours?.toString().replace('.', ',') ?? '');
  const used = adventure ? campaignsOfAdventure(adventure.id) : [];
  const master = hasMasterData.value;
  const loadedNotes = useAdventureNotes(adventure?.id ?? null);
  const [priv, setPriv] = useState<AdventureNotes | null>(null);
  useEffect(() => { if (loadedNotes && !priv) setPriv(loadedNotes); }, [loadedNotes]);
  const p = priv ?? { notes: '', links: [] };

  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    const { notes: _old, ...rest } = d as Data<Adventure> & { notes?: string };
    const data: Data<Adventure> = { ...rest, name: d.name.trim(), plannedHours: parseNumber(hours) };
    const id = adventure?.id ?? db().repos.adventures.newId();
    // campaña y arco: sin campaña, ni arco ni orden; al cambiar de sitio, al final de su nuevo bloque
    if (!data.sagaId) { delete data.sagaId; delete data.arcId; delete data.order; }
    else {
      const s = sagaById(data.sagaId);
      if (!s?.hasArcs || !s.arcs.some(a => a.id === data.arcId)) delete data.arcId;
      const moved = !adventure || adventure.sagaId !== data.sagaId || (adventure.arcId ?? '') !== (data.arcId ?? '');
      if (moved || data.order == null) {
        data.order = nextOrder(adventures.value.filter(a => a.id !== id && a.sagaId === data.sagaId && (!s?.hasArcs || a.arcId === data.arcId)));
      }
    }
    if (data.plannedHours == null) delete data.plannedHours;
    const ops: BatchOp[] = [{ op: 'set', col: 'adventures', id, data: adventure?.createdAt ? { ...data, createdAt: adventure.createdAt } : data }];
    // las notas y enlaces van aparte (solo masters); solo se escriben si han cambiado
    const nextPriv: AdventureNotes = { notes: p.notes, links: cleanLinks(p.links) };
    const changed = JSON.stringify(nextPriv) !== JSON.stringify(loadedNotes ?? { notes: '', links: [] });
    if (master && changed) ops.push({ op: 'set', col: 'adventureNotes', id, data: nextPriv });
    if (await done(() => db().batch(ops), adventure ? 'Aventura guardada' : 'Aventura creada')) {
      if (!adventure) onCreated?.(id);
      onClose();
    }
  };
  const remove = async () => {
    if (!adventure) return;
    if (used.length) {
      await confirmDialog({ title: 'No se puede borrar', message: `La usan ${used.length === 1 ? 'la partida' : 'las partidas'} ${used.map(c => `«${c.name}»`).join(', ')}.`, confirm: 'Entendido' });
      return;
    }
    const ok = await confirmDialog({ title: `¿Borrar «${adventure.name}»?`, message: 'No se puede deshacer.', confirm: 'Borrar aventura', danger: true });
    if (ok && await done(() => db().batch([
      { op: 'delete', col: 'adventures', id: adventure.id },
      { op: 'delete', col: 'adventureNotes', id: adventure.id },
    ]), 'Aventura borrada')) onClose();
  };

  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="adv-title">
        <ModalClose onClick={onClose} />
        <form class="stack" onSubmit={save}>
          <h2 id="adv-title">{adventure ? 'Aventura' : 'Nueva aventura'} {!chooseGame && <span class="muted small">· {game.name}</span>}</h2>
          <div class="form">
            <label class="field-main field-wide">
              <span class="field-label">Nombre</span>
              <input class="input" value={d.name} required autoFocus onInput={e => set({ name: (e.currentTarget as HTMLInputElement).value })} />
            </label>
            {chooseGame && (
              <label class="field-main">
                <span class="field-label">Juego</span>
                <select class="input" value={d.gameId} onChange={e => setD(x => ({ ...x, gameId: (e.currentTarget as HTMLSelectElement).value, sagaId: undefined, arcId: undefined }))}>
                  {games.value.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
            )}
            <label class="field-main">
              <span class="field-label">Campaña</span>
              <select class="input" value={d.sagaId ?? ''} onChange={e => setSaga((e.currentTarget as HTMLSelectElement).value)}>
                <option value="">— Aventura independiente —</option>
                {gameSagas.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {saga?.hasArcs && (
              <label class="field-main">
                <span class="field-label">Arco narrativo</span>
                <select class="input" value={d.arcId ?? ''} onChange={e => set({ arcId: (e.currentTarget as HTMLSelectElement).value || undefined })}>
                  {!saga.arcs.length && <option value="">La campaña aún no tiene arcos</option>}
                  {saga.arcs.length > 0 && !saga.arcs.some(a => a.id === d.arcId) && <option value="">— Sin arco —</option>}
                  {saga.arcs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            )}
            <label class="field-main" title="Horas de juego en que debería terminarse: con ellas se mide el avance de sus partidas">
              <span class="field-label">Horas previstas</span>
              <input class="input" inputMode="decimal" value={hours} placeholder="p. ej. 40" onInput={e => setHours((e.currentTarget as HTMLInputElement).value)} />
            </label>
            <label class="field-main field-wide">
              <span class="field-label">Fuente</span>
              <input class="input" value={d.source} placeholder="Libro, editorial, autor o enlace" onInput={e => set({ source: (e.currentTarget as HTMLInputElement).value })} />
            </label>
            <label class="field-main field-wide">
              <span class="field-label">Descripción</span>
              <textarea class="input" rows={3} value={d.description} placeholder="De qué va, ambientación, gancho…" onInput={e => set({ description: (e.currentTarget as HTMLTextAreaElement).value })} />
            </label>
          </div>
          {master ? (
            <fieldset class="subform subform-secret">
              <legend class="field-label"><Icon name="lock" size={14} /> Solo masters</legend>
              {!priv ? <p class="muted small">Cargando…</p> : (
                <div class="stack">
                  <LinksEditor links={p.links} onChange={links => setPriv({ ...p, links })} />
                  <label class="field-main">
                    <span class="field-label">Notas de master</span>
                    <textarea class="input" rows={4} value={p.notes} placeholder="Preparación, cambios, ideas…"
                      onInput={e => setPriv({ ...p, notes: (e.currentTarget as HTMLTextAreaElement).value })} />
                  </label>
                  <p class="muted small" style={{ margin: '0' }}>Los enlaces y las notas solo los ven los masters (ni los jugadores ni el admin, salvo que un master le dé acceso).</p>
                </div>
              )}
            </fieldset>
          ) : (
            <p class="muted small"><Icon name="lock" size={14} /> Los enlaces y las notas de la aventura solo los ven los masters.</p>
          )}
          {used.length > 0 && (
            <p class="muted small">Partidas: {used.map((c, i) => <span key={c.id}>{i > 0 && ', '}<a href={href('partidas', c.id)}>{c.name}</a></span>)}</p>
          )}
          {saga && adventure && <p class="muted small" style={{ margin: '0' }}>En la campaña <a href={href('aventuras', 'campana', saga.id)}>{saga.name}</a>.</p>}
          <div class="row">
            {adventure && <button type="button" class="btn btn-ghost" onClick={remove}><Icon name="trash" size={16} />Borrar</button>}
            <span class="grow" />
            <button type="button" class="btn" onClick={onClose}>Cancelar</button>
            <button class="btn btn-primary" disabled={!d.name.trim()}>{adventure ? 'Guardar' : 'Crear aventura'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Enlaces a los documentos de la aventura: se abren en otra pestaña; se añaden, cambian y quitan. */
function LinksEditor({ links, onChange }: { links: AdventureLink[]; onChange: (l: AdventureLink[]) => void }) {
  const [url, setUrl] = useState('');
  const [desc, setDesc] = useState('');
  const clean = cleanUrl(url);
  const bad = !!url.trim() && !clean;
  const add = () => {
    if (!clean) return;
    onChange([...links, { url: clean, description: desc.trim() }]);
    setUrl(''); setDesc('');
  };
  const patch = (i: number, p: Partial<AdventureLink>) => onChange(links.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  return (
    <div class="links">
      <span class="field-label">Enlaces</span>
      {links.length === 0 && <p class="muted small" style={{ margin: '0' }}>Documentos donde preparas la partida: Google Docs, webs de preparación…</p>}
      {links.map((l, i) => {
        const ok = cleanUrl(l.url);
        return (
          <div key={i} class="link-row">
            {ok
              ? <a class="icon-btn" href={ok} target="_blank" rel="noopener noreferrer" title={`Abrir «${linkTitle(l)}» en otra pestaña`} aria-label={`Abrir ${linkTitle(l)}`}><Icon name="external" size={18} /></a>
              : <span class="icon-btn" title="Enlace no válido"><Icon name="close" size={18} /></span>}
            <input class="input" value={l.description} placeholder="Descripción" aria-label="Descripción del enlace"
              onInput={e => patch(i, { description: (e.currentTarget as HTMLInputElement).value })} />
            <input class={`input input-mono${ok ? '' : ' input-bad'}`} value={l.url} placeholder="https://…" aria-label="Dirección del enlace"
              onInput={e => patch(i, { url: (e.currentTarget as HTMLInputElement).value })} />
            <IconButton icon="trash" label={`Quitar el enlace ${linkTitle(l)}`} danger onClick={() => onChange(links.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      <div class="link-row link-new">
        <span class="icon-btn" aria-hidden="true"><Icon name="link" size={18} /></span>
        <input class="input" value={desc} placeholder="Descripción (p. ej. Guion de la sesión)" aria-label="Descripción del enlace nuevo"
          onInput={e => setDesc((e.currentTarget as HTMLInputElement).value)} onKeyDown={enter} />
        <input class={`input input-mono${bad ? ' input-bad' : ''}`} value={url} placeholder="https://docs.google.com/…" aria-label="Dirección del enlace nuevo"
          onInput={e => setUrl((e.currentTarget as HTMLInputElement).value)} onKeyDown={enter} />
        <button type="button" class="btn btn-sm" disabled={!clean} onClick={add}><Icon name="plus" size={16} />Añadir</button>
      </div>
      {bad && <span class="form-error">Solo se admiten enlaces web (http o https).</span>}
    </div>
  );
}
