/* Aventuras de un juego: lista y ventana para crearlas o cambiarlas. */
import { useEffect, useState } from 'preact/hooks';
import type { Adventure, AdventureLink, AdventureNotes, Game, ListOption, WithId } from '@/domain/types';
import { newAdventure } from '@/domain/campaigns';
import { fmtNum, parseNumber } from '@/domain/time';
import { adventures, db, hasMasterData, lists } from '@/app/state';
import { cleanLinks, cleanUrl, linkTitle } from '@/domain/privacy';
import { href } from '@/app/router';
import type { BatchOp, Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, ModalClose } from '@/ui/bits';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { campaignsOfAdventure } from '@/features/campaigns/ops';

export const optionLabel = (list: ListOption[], id: string) => list.find(o => o.id === id)?.label ?? '';

export function AdventuresTab({ game }: { game: WithId<Game> }) {
  const [editing, setEditing] = useState<WithId<Adventure> | 'new' | null>(null);
  const list = adventures.value.filter(a => a.gameId === game.id);
  const l = lists.value;
  const priv = useAllAdventureNotes();
  return (
    <>
      <div class="row wrap" style={{ marginBottom: 'var(--sp-4)' }}>
        <p class="muted grow" style={{ margin: '0' }}>Aventuras de este juego. Una partida es una aventura jugada por un grupo; la segunda parte de una aventura es otra aventura.</p>
        <button class="btn btn-primary" onClick={() => setEditing('new')}><Icon name="plus" />Nueva aventura</button>
      </div>
      {list.length === 0 ? (
        <div class="panel"><Empty icon="campaigns" title="Todavía no hay aventuras">Crea la primera con «Nueva aventura» (también se pueden crear al empezar una partida).</Empty></div>
      ) : (
        <div class="cards">
          {list.map(a => {
            const used = campaignsOfAdventure(a.id);
            return (
              <button key={a.id} type="button" class="card card-btn" onClick={() => setEditing(a)}>
                <span class="card-bar" style={{ background: game.color }} />
                <div class="row wrap">
                  {a.duration && <Chip>{optionLabel(l.adventureDurations, a.duration)}</Chip>}
                  {a.origin && <Chip tone="muted">{optionLabel(l.adventureOrigins, a.origin)}</Chip>}
                  {a.plannedHours != null && <Chip tone="muted">{fmtNum(a.plannedHours)} h previstas</Chip>}
                  {(priv[a.id]?.links.length ?? 0) > 0 && <Chip tone="muted"><Icon name="link" size={14} />{priv[a.id]!.links.length}</Chip>}
                </div>
                <h3>{a.name}</h3>
                <div class="muted small">{used.length ? `${used.length} ${used.length === 1 ? 'partida' : 'partidas'}` : 'Sin partidas'}{a.source ? ` · ${a.source}` : ''}</div>
              </button>
            );
          })}
        </div>
      )}
      {editing && <AdventureDialog game={game} adventure={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** Notas y enlaces de todas las aventuras (solo si se pueden ver los datos de master). */
function useAllAdventureNotes(): Record<string, AdventureNotes> {
  const [all, setAll] = useState<Record<string, AdventureNotes>>({});
  const can = hasMasterData.value;
  useEffect(() => {
    if (!can) { setAll({}); return; }
    return db().repos.adventureNotes.watch(l => setAll(Object.fromEntries(l.map(d => [d.id, { notes: d.notes ?? '', links: d.links ?? [] }]))), () => setAll({}));
  }, [can]);
  return all;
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

/** Crear o cambiar una aventura. */
export function AdventureDialog({ game, adventure, onClose, onCreated }: {
  game: WithId<Game>; adventure: WithId<Adventure> | null; onClose: () => void; onCreated?: (id: string) => void;
}) {
  const l = lists.value;
  const [d, setD] = useState<Data<Adventure>>(() => {
    if (!adventure) return newAdventure(game.id, '', l.adventureDurations[0]?.id ?? '', l.adventureOrigins[0]?.id ?? '');
    const { id: _i, createdAt: _c, updatedAt: _u, updatedBy: _b, ...rest } = adventure;
    return rest;
  });
  const set = (patch: Partial<Data<Adventure>>) => setD(x => ({ ...x, ...patch }));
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
    const data = { ...rest, name: d.name.trim(), plannedHours: parseNumber(hours) };
    const id = adventure?.id ?? db().repos.adventures.newId();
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
          <h2 id="adv-title">{adventure ? 'Aventura' : 'Nueva aventura'} <span class="muted small">· {game.name}</span></h2>
          <div class="form">
            <label class="field-main field-wide">
              <span class="field-label">Nombre</span>
              <input class="input" value={d.name} required autoFocus onInput={e => set({ name: (e.currentTarget as HTMLInputElement).value })} />
            </label>
            <label class="field-main">
              <span class="field-label">Duración</span>
              <select class="input" value={d.duration} onChange={e => set({ duration: (e.currentTarget as HTMLSelectElement).value })}>
                <option value="">—</option>
                {l.adventureDurations.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
            <label class="field-main">
              <span class="field-label">Origen</span>
              <select class="input" value={d.origin} onChange={e => set({ origin: (e.currentTarget as HTMLSelectElement).value })}>
                <option value="">—</option>
                {l.adventureOrigins.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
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
