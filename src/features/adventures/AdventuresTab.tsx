/* Aventuras de un juego: lista y ventana para crearlas o cambiarlas. */
import { useState } from 'preact/hooks';
import type { Adventure, Game, ListOption, WithId } from '@/domain/types';
import { newAdventure } from '@/domain/campaigns';
import { fmtNum, parseNumber } from '@/domain/time';
import { adventures, db, lists } from '@/app/state';
import { href } from '@/app/router';
import type { Data } from '@/data';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, ModalClose } from '@/ui/bits';
import { confirmDialog, done, run } from '@/ui/feedback';
import { campaignsOfAdventure } from '@/features/campaigns/ops';

export const optionLabel = (list: ListOption[], id: string) => list.find(o => o.id === id)?.label ?? '';

export function AdventuresTab({ game }: { game: WithId<Game> }) {
  const [editing, setEditing] = useState<WithId<Adventure> | 'new' | null>(null);
  const list = adventures.value.filter(a => a.gameId === game.id);
  const l = lists.value;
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

  const save = async (e: Event) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    const data = { ...d, name: d.name.trim(), plannedHours: parseNumber(hours) };
    if (adventure) {
      if (await done(() => db().repos.adventures.set(adventure.id, data), 'Aventura guardada')) onClose();
    } else {
      const id = await run(() => db().repos.adventures.create(data), 'Aventura creada');
      if (id) { onCreated?.(id); onClose(); }
    }
  };
  const remove = async () => {
    if (!adventure) return;
    if (used.length) {
      await confirmDialog({ title: 'No se puede borrar', message: `La usan ${used.length === 1 ? 'la partida' : 'las partidas'} ${used.map(c => `«${c.name}»`).join(', ')}.`, confirm: 'Entendido' });
      return;
    }
    const ok = await confirmDialog({ title: `¿Borrar «${adventure.name}»?`, message: 'No se puede deshacer.', confirm: 'Borrar aventura', danger: true });
    if (ok && await done(() => db().repos.adventures.remove(adventure.id), 'Aventura borrada')) onClose();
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
            <label class="field-main field-wide">
              <span class="field-label">Notas</span>
              <textarea class="input" rows={3} value={d.notes} placeholder="Para el master: preparación, cambios, ideas…" onInput={e => set({ notes: (e.currentTarget as HTMLTextAreaElement).value })} />
            </label>
          </div>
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
