/* Una ficha: se rellena sobre su layout (o como formulario si el juego aún no tiene layout).
 * Admin y master lo cambian todo; el jugador, su retrato y los campos editables por el jugador. */
import { useEffect, useState } from 'preact/hooks';
import type { Character, CharacterStatus, FieldDef, Game, WithId } from '@/domain/types';
import { STATUS, characterLabel, statusLabel } from '@/domain/characters';
import { baseFontSize, effectiveTextStyle } from '@/domain/textStyle';
import { asText } from '@/domain/characters';
import { campaigns, characterById, db, gameById, isStaff, layoutsOf, loaded, playerName, players, sessions } from '@/app/state';
import { campaignLayoutFor } from '@/domain/campaigns';
import { campaignsWithCharacter, detachCharacterOps } from '@/features/campaigns/ops';
import { href, navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, PageHeader } from '@/ui/bits';
import { TextInput } from '@/ui/form';
import { confirmDialog, done, errorText, run, toast } from '@/ui/feedback';
import { SheetPage } from '@/sheet/SheetPage';
import { MarkdownDialog, SheetStyle, useLayoutImages, useScope, useWidth } from '@/sheet/common';
import { exportImages, exportPdf, layoutFor, printSheets, type PrintItem } from '@/sheet/print';
import { FieldsForm } from './FieldsForm';
import { usePortrait, useCharacterEditor } from './useCharacterEditor';

export function CharacterPage({ id }: { id: string }) {
  if (!loaded.value.characters || !loaded.value.games || !loaded.value.layouts) return <Loading />;
  const c = characterById(id);
  const g = c ? gameById(c.gameId) : null;
  if (!c || !g) {
    return <div class="panel"><Empty icon="sheets" title="Esta ficha no existe o no tienes acceso"><a href={href('fichas')}>Volver a las fichas</a></Empty></div>;
  }
  return <Sheet key={id} c={c} g={g} />;
}

/** Ancho de página cómodo al «Ajustar»: en pantallas anchas, varias páginas una al lado de otra. */
const PAGE_MIN = 760, PAGE_MAX = 1200, PAGE_GAP = 24;
function fitScale(available: number, pages: number, pageWidth: number): number {
  const perRow = Math.max(1, Math.min(pages, Math.floor((available + PAGE_GAP) / (PAGE_MIN + PAGE_GAP))));
  const col = Math.min(PAGE_MAX, (available - PAGE_GAP * (perRow - 1)) / perRow);
  return Math.min(1.6, (col - 2) / pageWidth);
}

const ZOOMS = [['fit', 'Ajustar'], ['0.75', '75 %'], ['1', '100 %'], ['1.5', '150 %']] as const;

function Sheet({ c, g }: { c: WithId<Character>; g: WithId<Game> }) {
  const staff = isStaff.value;
  const ed = useCharacterEditor(c, g);
  const { portrait, actions } = usePortrait(c.id);
  const gameLayouts = layoutsOf(g.id);
  // por defecto, el layout de su partida activa más reciente; si no, el del juego
  const [layoutId, setLayoutId] = useState(() => campaignLayoutFor(c.id, campaigns.value, sessions.value) ?? '');
  const layout = layoutFor(g, gameLayouts, layoutId);
  const inCampaigns = campaignsWithCharacter(c.id);
  const images = useLayoutImages(layout);
  const [zoom, setZoom] = useState('fit');
  const [wrapRef, wrapW] = useWidth<HTMLDivElement>();
  const [editing, setEditing] = useState<FieldDef | null>(null);
  const [busy, setBusy] = useState('');
  const style = effectiveTextStyle(g.textStyle, layout?.textStyle);
  const scope = useScope();

  const placed = new Set(layout?.pages.flatMap(p => p.zones.map(z => z.field)) ?? []);
  const rest = g.fields.filter(f => !placed.has(f.key));

  const item = (): PrintItem | null => (layout ? { character: { ...c, values: ed.values }, game: g, layout } : null);
  const exporting = async (what: 'pdf' | 'png') => {
    const it = item();
    if (!it) return;
    await ed.flush();
    setBusy('Preparando…');
    try {
      const fn = what === 'pdf' ? exportPdf : exportImages;
      await fn([it], (n, t) => setBusy(`Página ${n} de ${t}…`));
    } catch (e) {
      toast(`No se ha podido exportar: ${errorText(e)}`, 'error');
    } finally { setBusy(''); }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: `¿Borrar la ficha de «${characterLabel(c)}»?`,
      message: 'Se borran la ficha, su retrato y sus notas. No se puede deshacer.\nSi el personaje ha muerto o se ha retirado, mejor cambia su estado.',
      confirm: 'Borrar ficha', danger: true,
    });
    if (!ok) return;
    const gone = await done(() => db().batch([
      ...detachCharacterOps(c.id),
      { op: 'delete', col: 'portraits', id: c.id },
      { op: 'delete', col: 'characterNotes', id: c.id },
      { op: 'delete', col: 'characters', id: c.id },
    ]), 'Ficha borrada');
    if (gone) navigate('fichas');
  };

  const duplicate = async () => {
    await ed.flush();
    const { id: _i, createdAt: _c, updatedAt: _u, updatedBy: _b, ...data } = c;
    const nid = await run(() => db().repos.characters.create({ ...data, values: ed.values, name: `${c.name} (copia)`, playerId: '' }), 'Ficha duplicada');
    if (nid && portrait) await run(() => db().repos.portraits.set(nid, { image: portrait.image, fit: portrait.fit, x: portrait.x, y: portrait.y }));
    if (nid) navigate('fichas', nid);
  };

  return (
    <>
      <PageHeader back={href('fichas')} title={characterLabel(c)}
        chips={<>
          <a href={href('juegos', g.id)}><Chip color={g.color}>{g.shortName || g.name}</Chip></a>
          {c.status !== 'active' && <Chip tone={STATUS.find(s => s.id === c.status)?.tone}>{statusLabel(c.status)}</Chip>}
          {ed.saving && <Chip tone="muted">Guardando…</Chip>}
        </>}
        sub={<>
          {c.playerId ? playerName(c.playerId) : 'Sin asignar'}
          {inCampaigns.length > 0 && <> · {inCampaigns.map((x, i) => <span key={x.id}>{i > 0 && ', '}{staff ? <a href={href('partidas', x.id)}>{x.name}</a> : x.name}</span>)}</>}
        </>}
        actions={staff && <>
          <IconButton icon="copy" label="Duplicar ficha" onClick={duplicate} />
          <IconButton icon="trash" label="Borrar ficha" danger onClick={remove} />
        </>} />

      <section class="panel sheet-bar">
        {staff && (
          <>
            <label class="field-main">
              <span class="field-label">Jugador</span>
              <select class="input" value={c.playerId ?? ''}
                onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; void run(() => db().batch([
                  { op: 'update', col: 'characters', id: c.id, data: { playerId: v || undefined } },
                  // si era el personaje de otro jugador en alguna partida, deja de serlo
                  ...detachCharacterOps(c.id, v || undefined),
                ])); }}>
                <option value="">Sin asignar</option>
                {players.value.filter(p => p.active || p.id === c.playerId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label class="field-main">
              <span class="field-label">Estado</span>
              <select class="input" value={c.status}
                onChange={e => void run(() => db().repos.characters.update(c.id, { status: (e.currentTarget as HTMLSelectElement).value as CharacterStatus }))}>
                {STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          </>
        )}
        {gameLayouts.length > 1 && (
          <label class="field-main">
            <span class="field-label">Layout</span>
            <select class="input" value={layout?.id ?? ''} onChange={e => setLayoutId((e.currentTarget as HTMLSelectElement).value)}>
              {gameLayouts.filter(l => l.pages.length).map(l => <option key={l.id} value={l.id}>{l.name}{l.id === g.defaultLayoutId ? ' (por defecto)' : ''}</option>)}
            </select>
          </label>
        )}
        <span class="grow" />
        {layout && (
          <div class="row wrap">
            <select class="input input-sm" aria-label="Zoom" value={zoom} onChange={e => setZoom((e.currentTarget as HTMLSelectElement).value)}>
              {ZOOMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
            <button class="btn btn-ghost" disabled={!!busy} onClick={async () => { await ed.flush(); const it = item(); if (it) await printSheets([it]).catch(e => toast(errorText(e), 'error')); }}>
              <Icon name="print" size={16} />Imprimir
            </button>
            <button class="btn btn-ghost" disabled={!!busy} onClick={() => exporting('pdf')}><Icon name="download" size={16} />PDF</button>
            <button class="btn btn-ghost" disabled={!!busy} onClick={() => exporting('png')}><Icon name="image" size={16} />Imagen</button>
          </div>
        )}
      </section>
      {busy && <div class="loading"><span class="spinner" />{busy}</div>}

      <SheetStyle style={style} scope={scope} />
      <div class={`sheet-layout${rest.length > 0 || staff ? ' has-side' : ''}`}>
      <div class="sheet-main">
      {!layout && (
        <p class="notice">
          {staff
            ? <>Este juego aún no tiene layout para dibujar la ficha. Mientras, se rellena como formulario. <a href={href('juegos', g.id, 'layouts')}>Crear un layout</a></>
            : 'Este juego aún no tiene layout: la ficha se ve como formulario.'}
        </p>
      )}
      {layout && (
        <div class="sheet-pages" ref={wrapRef}>
          {wrapW > 0 && layout.pages.map(p => {
            const scale = zoom === 'fit' ? fitScale(wrapW, layout.pages.length, p.width) : Number(zoom);
            return (
              <figure key={p.id} class="sheet-fig">
                {layout.pages.length > 1 && <figcaption class="muted small">{p.name}</figcaption>}
                <div class="sheet-scroll">
                  <SheetPage page={p} image={images[p.id]} fields={g.fields} values={ed.values} portrait={portrait}
                    mode="edit" scale={scale} scope={scope} baseSize={baseFontSize(style)}
                    canEdit={ed.canEdit} onChange={ed.setValue} onEditText={setEditing}
                    portraitActions={ed.canEditPortrait ? actions : undefined} />
                </div>
              </figure>
            );
          })}
        </div>
      )}
      {layout && !staff && (
        <p class="muted small">Las zonas resaltadas en amarillo son las que puedes cambiar.</p>
      )}
      </div>

      <aside class="sheet-side">
      {rest.length > 0 && (
        <details class="panel sheet-rest" open={!layout}>
          <summary><h2>{layout ? `Datos que no están en este layout (${rest.length})` : 'Datos de la ficha'}</h2></summary>
          <FieldsForm fields={rest} values={ed.values} canEdit={ed.canEdit} onChange={ed.setValue} onEditText={setEditing}
            portrait={portrait} portraitActions={actions} canEditPortrait={ed.canEditPortrait} scope={scope} />
        </details>
      )}

      {staff && <MasterNotes id={c.id} />}
      </aside>
      </div>

      {editing && (
        <MarkdownDialog title={editing.label} value={asText(ed.values[editing.key])} scope={scope}
          onChange={v => ed.setValue(editing.key, v)} onClose={() => { setEditing(null); void ed.flush(); }} />
      )}
    </>
  );
}

/** Notas solo para admin y master (characterNotes: el jugador no puede leerlas). */
function MasterNotes({ id }: { id: string }) {
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => db().repos.characterNotes.watchOne(id, d => setNotes(d?.notes ?? ''), e => toast(errorText(e), 'error')), [id]);
  return (
    <section class="panel panel-secret">
      <h2><Icon name="lock" size={18} />Notas solo master</h2>
      <p class="muted small">Solo las ven admin y master; el jugador no puede leerlas.</p>
      {notes === null ? <Loading /> : (
        <TextInput multiline rows={4} value={notes} ariaLabel="Notas solo master" placeholder="Secretos, ganchos, lo que el jugador no sabe…"
          onCommit={v => void run(() => db().repos.characterNotes.set(id, { notes: v }))} />
      )}
    </section>
  );
}
