/* Una ficha: se rellena sobre su layout (o como formulario si el juego aún no tiene layout).
 * Admin y master lo cambian todo; el jugador, su retrato y los campos editables por el jugador.
 * Abierta desde una partida (#/fichas/<id>/partida/<partida>), usa el layout de esa partida. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Character, CharacterStatus, FieldDef, Game, LayoutPage, Paper, WithId } from '@/domain/types';
import { PAPERS, paperMM, paperOf } from '@/domain/layouts';
import { plural } from '@/domain/time';
import { STATUS, characterLabel, statusLabel } from '@/domain/characters';
import { baseFontSize, effectiveTextStyle } from '@/domain/textStyle';
import { asText } from '@/domain/characters';
import { campaignById, campaigns, characterById, characters, db, gameById, isStaff, layoutsOf, loaded, playerName, players, sessions } from '@/app/state';
import { campaignLayoutFor } from '@/domain/campaigns';
import { campaignsWithCharacter, detachCharacterOps } from '@/features/campaigns/ops';
import { href, navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Chip, Empty, IconButton, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { confirmDialog, done, errorText, run, toast } from '@/ui/feedback';
import { SheetPage } from '@/sheet/SheetPage';
import { MarkdownDialog, SheetStyle, useLayoutImages, useScope, useWidth } from '@/sheet/common';
import { exportImages, exportPdf, layoutFor, printSheets, type PrintItem } from '@/sheet/print';
import { FieldsForm } from './FieldsForm';
import { usePortrait, useCharacterEditor } from './useCharacterEditor';

export function CharacterPage({ id, campaignId }: { id: string; campaignId?: string }) {
  if (!loaded.value.characters || !loaded.value.games || !loaded.value.layouts) return <Loading />;
  const c = characterById(id);
  const g = c ? gameById(c.gameId) : null;
  if (!c || !g) {
    return <div class="panel"><Empty icon="sheets" title="Esta ficha no existe o no tienes acceso"><a href={href('fichas')}>Volver a las fichas</a></Empty></div>;
  }
  return <Sheet key={`${id}/${campaignId ?? ''}`} c={c} g={g} campaignId={campaignId} />;
}

/* ---------- zoom y páginas ---------- */
/** Zoom 1 (100 %) = tamaño real del papel en pantalla (96 px por pulgada). 'fit' = ajustar al ancho. */
type Zoom = number | 'fit';
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const PX_PER_MM = 96 / 25.4;
/** Ancho máximo de la página al ajustar (más ancha se lee peor). */
const FIT_MAX = 1300;
const realScale = (paper: Paper, page: LayoutPage) => (paperMM(paper, page)[0] * PX_PER_MM) / page.width;
const stepZoom = (z: number, dir: 1 | -1) =>
  (dir > 0 ? ZOOM_STEPS.find(s => s > z + 0.005) : [...ZOOM_STEPS].reverse().find(s => s < z - 0.005)) ?? z;
// se recuerdan al cambiar de ficha (carrusel)
let lastZoom: Zoom = 'fit';
let lastPage = 0;

function Sheet({ c, g, campaignId }: { c: WithId<Character>; g: WithId<Game>; campaignId?: string }) {
  const staff = isStaff.value;
  const ed = useCharacterEditor(c, g);
  const { portrait, actions } = usePortrait(c.id);
  const gameLayouts = layoutsOf(g.id);
  // desde una partida, el layout de esa partida; si no, el de su partida activa más reciente; si no, el del juego
  const from = campaignId ? campaignById(campaignId) : null;
  const [layoutId, setLayoutId] = useState(() => (from ? from.layoutId ?? '' : campaignLayoutFor(c.id, campaigns.value, sessions.value) ?? ''));
  const layout = layoutFor(g, gameLayouts, layoutId);
  const inCampaigns = campaignsWithCharacter(c.id);
  const images = useLayoutImages(layout);
  const [zoom, setZoomState] = useState<Zoom>(lastZoom);
  const setZoom = (z: Zoom) => { lastZoom = z; setZoomState(z); };
  const [pi, setPiState] = useState(lastPage);
  const setPi = (n: number) => { lastPage = n; setPiState(n); };
  const [wrapRef, wrapW] = useWidth<HTMLDivElement>();
  const [editing, setEditing] = useState<FieldDef | null>(null);
  const [busy, setBusy] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const restRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (restOpen) restRef.current?.focus({ preventScroll: true }); }, [restOpen]);
  const notes = useMasterNotes(staff ? c.id : null);
  const style = effectiveTextStyle(g.textStyle, layout?.textStyle);
  const scope = useScope();

  // campos del juego que este layout no dibuja: se ven y se editan en una ventana aparte
  const pageIdx = layout ? Math.max(0, Math.min(pi, layout.pages.length - 1)) : 0;
  const page = layout?.pages[pageIdx] ?? null;
  const placed = new Set(layout?.pages.flatMap(p => p.zones.map(z => z.field)) ?? []);
  const rest = layout ? g.fields.filter(f => !placed.has(f.key)) : [];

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

  // vista de la página: escala, zoom y textos
  const n = layout?.pages.length ?? 0;
  const real = layout && page ? realScale(paperOf(layout), page) : 1;
  const fit = page ? Math.max(0.05, Math.min(wrapW - 2, FIT_MAX) / page.width) : 1;
  const scale = zoom === 'fit' ? fit : zoom * real;
  const pct = Math.round((scale / real) * 100);
  const print = async () => { await ed.flush(); const it = item(); if (it) await printSheets([it]).catch(e => toast(errorText(e), 'error')); };

  return (
    <>
      <PageHeader back={from && staff ? href('partidas', from.id) : href('fichas')} title={characterLabel(c)}
        top={<SheetCarousel c={c} g={g} campaignId={from?.id} />}
        chips={<>
          <a href={href('juegos', g.id)}><Chip color={g.color}>{g.shortName || g.name}</Chip></a>
          {c.status !== 'active' && <Chip tone={STATUS.find(s => s.id === c.status)?.tone}>{statusLabel(c.status)}</Chip>}
          {ed.saving && <Chip tone="muted">Guardando…</Chip>}
        </>}
        sub={<>
          {staff
            ? <button type="button" class="link-btn link-plain" title="Cambiar el jugador o el estado de la ficha" onClick={() => setInfoOpen(true)}>
              {c.playerId ? playerName(c.playerId) : 'Sin asignar'}
            </button>
            : c.playerId ? playerName(c.playerId) : 'Sin asignar'}
          {inCampaigns.length > 0 && <> · {inCampaigns.map((x, i) => <span key={x.id}>{i > 0 && ', '}{staff ? <a href={href('partidas', x.id)}>{x.name}</a> : x.name}</span>)}</>}
        </>}
        actions={<>
          {layout && <>
            <IconButton icon="print" label="Imprimir" disabled={!!busy} onClick={print} />
            <IconButton icon="download" label="Descargar PDF" disabled={!!busy} onClick={() => exporting('pdf')} />
            <IconButton icon="image" label="Descargar imagen" disabled={!!busy} onClick={() => exporting('png')} />
          </>}
          {staff && <>
            <span class="actions-sep" aria-hidden="true" />
            <IconButton icon="copy" label="Duplicar ficha" onClick={duplicate} />
            <IconButton icon="trash" label="Borrar ficha" danger onClick={remove} />
          </>}
        </>} />

      <section class="panel sheet-bar" aria-label="Opciones de la ficha">
        <div class="bar-group bar-layout">
          <span class="field-label" id="lay-label">Layout{layout && (
            <span class="bar-note" title="Papel y páginas del layout">{PAPERS[paperOf(layout)].label} · {plural(n, 'página', 'páginas')}</span>
          )}</span>
          {gameLayouts.filter(l => l.pages.length).length > 1
            ? (
              <select class="input" aria-labelledby="lay-label" value={layout?.id ?? ''} onChange={e => setLayoutId((e.currentTarget as HTMLSelectElement).value)}>
                {gameLayouts.filter(l => l.pages.length).map(l => <option key={l.id} value={l.id}>{l.name}{l.id === g.defaultLayoutId ? ' (por defecto)' : ''}</option>)}
              </select>
            )
            : <span class="input input-static">{layout?.name ?? 'Sin layout: formulario'}</span>}
        </div>
        {layout && page && (<>
          <div class="bar-group">
            <span class="field-label">Página</span>
            <div class="seg" role="group" aria-label="Páginas">
              <button type="button" aria-label="Página anterior" title="Página anterior" disabled={pageIdx === 0} onClick={() => setPi(pageIdx - 1)}><Icon name="left" size={16} /></button>
              <span class="seg-label" aria-live="polite">{pageIdx + 1} de {n}{page.name ? <span class="muted seg-sub">· {page.name}</span> : null}</span>
              <button type="button" aria-label="Página siguiente" title="Página siguiente" disabled={pageIdx >= n - 1} onClick={() => setPi(pageIdx + 1)}><Icon name="right" size={16} /></button>
            </div>
          </div>
          <div class="bar-group">
            <span class="field-label">Zoom</span>
            <div class="seg" role="group" aria-label="Zoom">
              <button type="button" aria-label="Reducir" title="Reducir" disabled={pct <= ZOOM_STEPS[0]! * 100} onClick={() => setZoom(stepZoom(scale / real, -1))}><Icon name="minus" size={16} /></button>
              <button type="button" class="seg-label" title="Tamaño real (100 %)" onClick={() => setZoom(1)}>{pct} %</button>
              <button type="button" aria-label="Ampliar" title="Ampliar" disabled={pct >= ZOOM_STEPS.at(-1)! * 100} onClick={() => setZoom(stepZoom(scale / real, 1))}><Icon name="plus" size={16} /></button>
              <button type="button" class={zoom === 'fit' ? 'on' : ''} aria-pressed={zoom === 'fit'} title="Ajustar al ancho de la pantalla" onClick={() => setZoom('fit')}>Ajustar</button>
            </div>
          </div>
        </>)}
        <span class="grow" />
        {(rest.length > 0 || staff) && (
          <div class="bar-group">
            <span class="field-label">Más datos</span>
            <div class="seg" role="group" aria-label="Más datos">
              {rest.length > 0 && (
                <button type="button" title="Campos del juego que este layout no dibuja"
                  aria-label={`Datos que no están en este layout (${rest.length})`} onClick={() => setRestOpen(true)}>
                  <Icon name="list" size={16} />Otros datos<span class="count">{rest.length}</span>
                </button>
              )}
              {staff && (
                <button type="button" class="secret" title="Notas solo master: el jugador no las ve"
                  aria-label={`Notas solo master${notes ? ' (tiene notas)' : ''}`} onClick={() => setNotesOpen(true)}>
                  <Icon name="lock" size={16} />Notas{!!notes && <span class="count count-on" aria-hidden="true">1</span>}
                </button>
              )}
            </div>
          </div>
        )}
      </section>
      {busy && <div class="loading"><span class="spinner" />{busy}</div>}

      <SheetStyle style={style} scope={scope} />
      {!layout && (
        <p class="notice">
          {staff
            ? <>Este juego aún no tiene layout para dibujar la ficha. Mientras, se rellena como formulario. <a href={href('juegos', g.id, 'layouts')}>Crear un layout</a></>
            : 'Este juego aún no tiene layout: la ficha se ve como formulario.'}
        </p>
      )}
      {layout && page && (
        <div class="sheet-one" ref={wrapRef}>
          {wrapW > 0 && (
            <div class="sheet-scroll">
              <SheetPage key={page.id} page={page} image={images[page.id]} fields={g.fields} values={ed.values} portrait={portrait}
                mode="edit" scale={scale} scope={scope} baseSize={baseFontSize(style)}
                canEdit={ed.canEdit} onChange={ed.setValue} onEditText={setEditing}
                portraitActions={ed.canEditPortrait ? actions : undefined} />
            </div>
          )}
        </div>
      )}
      {layout && !staff && (
        <p class="muted small">Las zonas resaltadas en amarillo son las que puedes cambiar.</p>
      )}
      {!layout && (
        <section class="panel">
          <h2>Datos de la ficha</h2>
          <FieldsForm fields={g.fields} values={ed.values} canEdit={ed.canEdit} onChange={ed.setValue} onEditText={setEditing}
            portrait={portrait} portraitActions={actions} canEditPortrait={ed.canEditPortrait} scope={scope} />
        </section>
      )}

      {restOpen && (
        <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) setRestOpen(false); }}
          onKeyDown={e => { if (e.key === 'Escape') setRestOpen(false); }}>
          <div class="modal modal-xl" role="dialog" aria-modal="true" aria-labelledby="rest-title" tabIndex={-1} ref={restRef}>
            <ModalClose onClick={() => setRestOpen(false)} />
            <h2 id="rest-title">Datos que no están en este layout</h2>
            <p class="muted small">Campos del juego que este layout no dibuja. Se guardan mientras escribes.</p>
            <FieldsForm fields={rest} allFields={g.fields} values={ed.values} canEdit={ed.canEdit} onChange={ed.setValue} onEditText={setEditing}
              portrait={portrait} portraitActions={actions} canEditPortrait={ed.canEditPortrait} scope={scope} />
            <div class="row end"><button type="button" class="btn btn-primary" onClick={() => setRestOpen(false)}>Hecho</button></div>
          </div>
        </div>
      )}
      {staff && notesOpen && notes !== null && <MasterNotesDialog id={c.id} notes={notes} onClose={() => setNotesOpen(false)} />}
      {staff && infoOpen && <SheetInfoDialog c={c} onClose={() => setInfoOpen(false)} />}

      {editing && (
        <MarkdownDialog title={editing.label} value={asText(ed.values[editing.key])} scope={scope}
          onChange={v => ed.setValue(editing.key, v)} onClose={() => { setEditing(null); void ed.flush(); }} />
      )}
    </>
  );
}

/**
 * Carrusel de fichas para pasar de una a otra: las de la partida (si se abrió desde una) o las activas
 * del mismo juego que se pueden ver. Se desliza hasta dejar en el centro la ficha que se está viendo.
 */
const carouselScroll = new Map<string, number>();
function SheetCarousel({ c, g, campaignId }: { c: WithId<Character>; g: WithId<Game>; campaignId?: string }) {
  const listRef = useRef<HTMLDivElement>(null);
  const cp = campaignId ? campaignById(campaignId) : null;
  const list = cp
    ? cp.members.map(m => (m.characterId ? characterById(m.characterId) : null)).filter((x): x is WithId<Character> => !!x)
    : characters.value.filter(x => x.gameId === g.id && (x.status === 'active' || x.id === c.id))
      .sort((a, b) => characterLabel(a).localeCompare(characterLabel(b), 'es'));
  const i = list.findIndex(x => x.id === c.id);
  const memo = cp ? `p:${cp.id}` : `g:${g.id}`;
  useLayoutEffect(() => {
    const box = listRef.current;
    const on = box?.querySelector<HTMLElement>('.on');
    if (!box || !on) return;
    // empieza donde se quedó (al venir de otra ficha) y se desliza hasta la actual
    box.scrollLeft = carouselScroll.get(memo) ?? 0;
    const target = box.scrollLeft + on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2;
    box.scrollTo({ left: target, behavior: carouselScroll.has(memo) ? 'smooth' : 'auto' });
    const save = () => carouselScroll.set(memo, box.scrollLeft);
    box.addEventListener('scroll', save, { passive: true });
    return () => { save(); box.removeEventListener('scroll', save); };
  }, [c.id, memo]);
  if (list.length < 2 || i < 0) return null;
  const link = (x: WithId<Character>) => (cp ? href('fichas', x.id, 'partida', cp.id) : href('fichas', x.id));
  const prev = list[(i - 1 + list.length) % list.length]!;
  const next = list[(i + 1) % list.length]!;
  return (
    <nav class="sheet-carousel" aria-label={cp ? `Fichas de la partida ${cp.name}` : `Fichas de ${g.shortName || g.name}`}>
      <a class="icon-btn" href={link(prev)} title={`Anterior: ${characterLabel(prev)}`} aria-label="Ficha anterior"><Icon name="left" size={18} /></a>
      <div class="sheet-carousel-list" ref={listRef}>
        {list.map(x => (
          <a key={x.id} class={`carousel-item${x.id === c.id ? ' on' : ''}`} href={link(x)} aria-current={x.id === c.id ? 'page' : undefined}
            title={[characterLabel(x), x.playerId ? playerName(x.playerId) : ''].filter(Boolean).join(' · ')}>
            <Avatar name={characterLabel(x)} color={g.color} size={26} />{characterLabel(x)}
          </a>
        ))}
      </div>
      <a class="icon-btn" href={link(next)} title={`Siguiente: ${characterLabel(next)}`} aria-label="Ficha siguiente"><Icon name="right" size={18} /></a>
    </nav>
  );
}

/** Ventana con el jugador y el estado de la ficha (solo admin y master). Se guardan al cambiarlos. */
function SheetInfoDialog({ c, onClose }: { c: WithId<Character>; onClose: () => void }) {
  const first = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => { first.current?.focus(); }, []);
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="si-title">
        <ModalClose onClick={onClose} />
        <h2 id="si-title">Jugador y estado</h2>
        <div class="form">
          <label class="field-main">
            <span class="field-label">Jugador</span>
            <select ref={first} class="input" value={c.playerId ?? ''}
              onChange={e => { const v = (e.currentTarget as HTMLSelectElement).value; void run(() => db().batch([
                { op: 'update', col: 'characters', id: c.id, data: { playerId: v || undefined } },
                // si era el personaje de otro jugador en alguna partida, deja de serlo
                ...detachCharacterOps(c.id, v || undefined),
              ]), 'Jugador cambiado'); }}>
              <option value="">Sin asignar</option>
              {players.value.filter(p => p.active || p.id === c.playerId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label class="field-main">
            <span class="field-label">Estado</span>
            <select class="input" value={c.status}
              onChange={e => void run(() => db().repos.characters.update(c.id, { status: (e.currentTarget as HTMLSelectElement).value as CharacterStatus }), 'Estado cambiado')}>
              {STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>
        <div class="row end"><button type="button" class="btn btn-primary" onClick={onClose}>Hecho</button></div>
      </div>
    </div>
  );
}

/** Notas solo para admin y master (characterNotes: el jugador no puede leerlas). null = cargando o sin permiso. */
function useMasterNotes(id: string | null): string | null {
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => (id ? db().repos.characterNotes.watchOne(id, d => setNotes(d?.notes ?? ''), e => toast(errorText(e), 'error')) : undefined), [id]);
  return notes;
}

/** Ventana flotante de las notas solo master: se guardan al cerrarla (con «Hecho», la X, Escape o fuera). */
function MasterNotesDialog({ id, notes, onClose }: { id: string; notes: string; onClose: () => void }) {
  const [text, setText] = useState(notes);
  const ta = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { ta.current?.focus(); }, []);
  const close = () => {
    if (text !== notes) void run(() => db().repos.characterNotes.set(id, { notes: text }), 'Notas guardadas');
    onClose();
  };
  return (
    <div class="modal-bg" onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div class="modal modal-wide modal-secret" role="dialog" aria-modal="true" aria-labelledby="mn-title">
        <ModalClose onClick={close} />
        <h2 id="mn-title"><Icon name="lock" size={18} />Notas solo master</h2>
        <p class="muted small">Solo las ven admin y master; el jugador no puede leerlas.</p>
        <textarea ref={ta} class="input" rows={12} value={text} aria-label="Notas solo master"
          placeholder="Secretos, ganchos, lo que el jugador no sabe…" onInput={e => setText((e.currentTarget as HTMLTextAreaElement).value)} />
        <div class="row end"><button type="button" class="btn btn-primary" onClick={close}>Hecho</button></div>
      </div>
    </div>
  );
}
