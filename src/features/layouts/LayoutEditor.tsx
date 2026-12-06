/* Editor de un layout (D63), en dos pantallas:
 *  - Páginas (#/juegos/<juego>/layouts/<id>): datos del layout (nombre, papel, estilo) y las páginas en miniatura
 *    (cambiar nombre, ordenar, cambiar la imagen, quitar y añadir).
 *  - Una página (…/<id>/<página>): la página a la izquierda (70 %, con su propio scroll) y un panel a la derecha (30 %):
 *    opciones fijas (volver, página «N de T», Editar zonas / Ver con datos, zoom) y debajo, según el modo, la zona
 *    seleccionada y la lista de campos, o la ficha con la que se ve y los estilos del layout con vista previa en vivo.
 * Se guarda solo (poco después de cada cambio). Ctrl+Z deshace. Posiciones y tamaños en px enteros. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FieldDef, Game, Layout, LayoutPage, Paper, Portrait, WithId, Zone } from '@/domain/types';
import {
  PAPERS, ORIENTATION_LABEL, assignField, blankPageSize, fieldOf, fitInPage, imageKey, newZone, orientationOf,
  orphanZones, paperOf, rescalePage, shortId, tableColumns, zoneKinds, type Orientation,
} from '@/domain/layouts';
import { groupsOf, kindLabel } from '@/domain/fields';
import { characterLabel, sampleValues } from '@/domain/characters';
import { baseFontSize, effectiveTextStyle } from '@/domain/textStyle';
import { normalize } from '@/domain/text';
import { characters, db, layoutById, loaded, playerName } from '@/app/state';
import { href, navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { Toggle } from '@/ui/form';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { PAGE_IMAGE, compressImage, pickImage } from '@/lib/images';
import { SheetPage } from '@/sheet/SheetPage';
import { SheetStyle, setCachedPageImage, useLayoutImages, useScope } from '@/sheet/common';
import { StyleEditor } from '@/features/styles/StyleEditor';
import { LayoutCanvas, type Rect } from './LayoutCanvas';

type L = WithId<Layout>;
const ZOOMS = [['fit', 'Ajustar al ancho'], ['page', 'Página entera'], ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %'], ['1.5', '150 %'], ['2', '200 %']] as const;
const pageName = (p: LayoutPage, i: number) => p.name || `Página ${i + 1}`;

export function LayoutEditor({ game, id, pageId }: { game: WithId<Game>; id: string; pageId?: string }) {
  if (!loaded.value.layouts) return <Loading />;
  const remote = layoutById(id);
  if (!remote || remote.gameId !== game.id) {
    return <div class="panel"><Empty icon="image" title="Este layout no existe"><a href={href('juegos', game.id, 'layouts')}>Volver a los layouts</a></Empty></div>;
  }
  return <Editor key={id} game={game} remote={remote} pageId={pageId} />;
}

function Editor({ game, remote, pageId }: { game: WithId<Game>; remote: L; pageId?: string }) {
  /* ---------- copia de trabajo, guardado y deshacer ---------- */
  const [draft, setDraft] = useState<L>(remote);
  const latest = useRef(draft);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hist = useRef<{ undo: L[]; redo: L[] }>({ undo: [], redo: [] });
  const [, setHistTick] = useState(0);

  useEffect(() => { if (!dirty.current) { latest.current = remote; setDraft(remote); } }, [remote]);

  const save = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const l = latest.current;
    const ok = await done(() => db().repos.layouts.update(l.id, { name: l.name, paper: l.paper, pages: l.pages, textStyle: l.textStyle }));
    if (!ok) dirty.current = true;
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void save(); e.preventDefault(); } };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); void save(); };
  }, []);

  const commit = (next: L) => {
    latest.current = next;
    setDraft(next);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 700);
  };
  /** Cambia el layout. gesture 'move' = sigue un arrastre o una escritura (no guarda otro paso para deshacer). */
  const change = (fn: (l: L) => L, gesture?: 'start' | 'move') => {
    const prev = latest.current;
    if (gesture !== 'move') {
      hist.current.undo.push(prev);
      if (hist.current.undo.length > 80) hist.current.undo.shift();
      hist.current.redo = [];
      setHistTick(t => t + 1);
    }
    commit(fn(prev));
  };
  const undo = () => {
    const h = hist.current;
    const prev = h.undo.pop();
    if (!prev) return;
    h.redo.push(latest.current);
    commit({ ...prev, pages: prev.pages.filter(p => latest.current.pages.some(q => q.id === p.id) || !p.hasImage) });
    setHistTick(t => t + 1);
  };
  const redo = () => {
    const h = hist.current;
    const next = h.redo.pop();
    if (!next) return;
    h.undo.push(latest.current);
    commit(next);
    setHistTick(t => t + 1);
  };

  const l = draft;
  const images = useLayoutImages(draft);
  const [busy, setBusy] = useState('');
  const pageUrl = (pid?: string) => (pid ? href('juegos', game.id, 'layouts', l.id, pid) : href('juegos', game.id, 'layouts', l.id));

  /* ---------- páginas ---------- */
  const setPageAt = (idx: number, fn: (p: LayoutPage) => LayoutPage, gesture?: 'start' | 'move') =>
    change(x => ({ ...x, pages: x.pages.map((p, i) => (i === idx ? fn(p) : p)) }), gesture);

  const addPage = async (kind: 'image' | Orientation) => {
    const pid = shortId('p', l.pages.map(p => p.id));
    let size: { width: number; height: number };
    let hasImage = false;
    if (kind === 'image') {
      const file = await pickImage();
      if (!file) return;
      setBusy('Preparando la imagen…');
      try {
        const img = await compressImage(file, PAGE_IMAGE);
        await db().repos.layoutImages.set(imageKey(l.id, pid), { image: img.dataUrl });
        setCachedPageImage(l.id, pid, img.dataUrl);
        size = { width: img.width, height: img.height };
        hasImage = true;
      } catch (e) {
        toast(`No se ha podido subir la imagen: ${errorText(e)}`, 'error');
        return;
      } finally { setBusy(''); }
    } else size = blankPageSize(paperOf(l), kind);
    change(x => ({ ...x, pages: [...x.pages, { id: pid, name: `Página ${x.pages.length + 1}`, ...size, hasImage, zones: [] }] }));
    await save();
  };

  const replaceImage = async (idx: number) => {
    const page = l.pages[idx];
    if (!page) return;
    const file = await pickImage();
    if (!file) return;
    setBusy('Preparando la imagen…');
    try {
      const img = await compressImage(file, PAGE_IMAGE);
      await db().repos.layoutImages.set(imageKey(l.id, page.id), { image: img.dataUrl });
      setCachedPageImage(l.id, page.id, img.dataUrl);
      setPageAt(idx, p => ({ ...rescalePage(p, img.width, img.height), hasImage: true }));
      await save();
      toast(page.hasImage && (img.width !== page.width || img.height !== page.height) ? 'Imagen cambiada; las zonas se han reescalado' : 'Imagen cambiada');
    } catch (e) {
      toast(`No se ha podido subir la imagen: ${errorText(e)}`, 'error');
    } finally { setBusy(''); }
  };

  const removePage = async (idx: number) => {
    const page = l.pages[idx];
    if (!page) return;
    const ok = await confirmDialog({
      title: `¿Quitar «${pageName(page, idx)}»?`,
      message: `Se quitan la página${page.hasImage ? ', su imagen' : ''} y sus ${page.zones.length} zonas. Los datos de las fichas no se tocan.`,
      confirm: 'Quitar página', danger: true,
    });
    if (!ok) return;
    change(x => ({ ...x, pages: x.pages.filter(p => p.id !== page.id) }));
    hist.current = { undo: [], redo: [] }; // la imagen se borra: no se puede deshacer
    await save();
    if (page.hasImage) await done(() => db().repos.layoutImages.remove(imageKey(l.id, page.id)));
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= l.pages.length) return;
    change(x => {
      const pages = x.pages.slice();
      [pages[idx], pages[j]] = [pages[j]!, pages[idx]!];
      return { ...x, pages };
    });
  };

  const h = hist.current;
  const undoRedo = (
    <>
      <IconButton icon="undo" label="Deshacer (Ctrl+Z)" disabled={!h.undo.length} onClick={undo} />
      <IconButton icon="redo" label="Rehacer (Ctrl+Y)" disabled={!h.redo.length} onClick={redo} />
    </>
  );
  const ctx: Ctx = { game, l, images, change, undo, redo, undoRedo, pageUrl, setPageAt };

  if (pageId) {
    const idx = l.pages.findIndex(p => p.id === pageId);
    if (idx < 0) {
      return <div class="panel"><Empty icon="image" title="Esta página ya no existe"><a href={pageUrl()}>Volver a las páginas</a></Empty></div>;
    }
    return <PageEditor key={pageId} ctx={ctx} idx={idx} />;
  }

  const orphans = orphanZones(l, game.fields).length;
  return (
    <>
      <PageHeader back={href('juegos', game.id, 'layouts')} title={l.name}
        chips={<><Chip color={game.color}>{game.shortName || game.name}</Chip>{game.defaultLayoutId === l.id && <Chip tone="ok">Por defecto</Chip>}</>}
        sub="Layout de ficha" actions={undoRedo} />

      <LayoutData ctx={ctx} />

      {orphans > 0 && (
        <p class="notice">
          Hay {orphans} {orphans === 1 ? 'zona que apunta' : 'zonas que apuntan'} a campos que ya no existen en el juego (marcadas en rojo).
          Asígnales otro campo o bórralas.
        </p>
      )}

      <h2 class="section-title"><Icon name="sheets" />Páginas <span class="muted small">· pulsa una para dibujar sus zonas</span></h2>
      {busy && <div class="loading"><span class="spinner" />{busy}</div>}
      <div class="ly-thumbs" role="list" aria-label="Páginas del layout">
        {l.pages.map((p, i) => (
          <div key={p.id} class="ly-thumb" role="listitem">
            <input class="input input-plain ly-thumb-name" aria-label={`Nombre de la página ${i + 1}`} value={p.name}
              onFocus={() => change(x => x)}
              onInput={e => { const v = (e.currentTarget as HTMLInputElement).value; setPageAt(i, pg => ({ ...pg, name: v }), 'move'); }} />
            <a class="ly-thumb-img" href={pageUrl(p.id)} aria-label={`Editar ${pageName(p, i)}`} title="Editar las zonas de esta página"
              style={{ aspectRatio: `${p.width} / ${p.height}` }}>
              {images[p.id] ? <img src={images[p.id]!} alt="" draggable={false} /> : p.hasImage ? <span class="spinner" /> : <span class="ly-thumb-blank">Sin imagen</span>}
            </a>
            <div class="muted small">{p.width} × {p.height} px · {ORIENTATION_LABEL[orientationOf(p)]} · {p.zones.length} {p.zones.length === 1 ? 'zona' : 'zonas'}</div>
            <div class="row ly-thumb-tools">
              <IconButton icon="left" label={`Mover «${pageName(p, i)}» antes`} disabled={i === 0} onClick={() => movePage(i, -1)} />
              <IconButton icon="right" label={`Mover «${pageName(p, i)}» después`} disabled={i === l.pages.length - 1} onClick={() => movePage(i, 1)} />
              <span class="grow" />
              <IconButton icon="image" label={`${p.hasImage ? 'Cambiar la imagen' : 'Poner imagen'} de «${pageName(p, i)}»`} disabled={!!busy} onClick={() => void replaceImage(i)} />
              <IconButton icon="trash" label={`Quitar «${pageName(p, i)}»`} danger onClick={() => void removePage(i)} />
            </div>
          </div>
        ))}
        <div class="ly-thumb ly-thumb-add" role="listitem">
          <div class="field-label">Añadir página</div>
          <button type="button" class="btn" disabled={!!busy} onClick={() => void addPage('image')}><Icon name="image" size={16} />Con imagen de plantilla…</button>
          <button type="button" class="btn" disabled={!!busy} onClick={() => void addPage('portrait')}><Icon name="sheets" size={16} />En blanco, vertical</button>
          <button type="button" class="btn" disabled={!!busy} onClick={() => void addPage('landscape')}><Icon name="sheetLandscape" size={16} />En blanco, horizontal</button>
          <p class="muted small">La imagen, mejor escaneada recta y con buena resolución (PNG o JPG).</p>
        </div>
      </div>
    </>
  );
}

interface Ctx {
  game: WithId<Game>;
  l: L;
  images: Record<string, string | null>;
  change: (fn: (l: L) => L, gesture?: 'start' | 'move') => void;
  undo: () => void;
  redo: () => void;
  undoRedo: preact.ComponentChildren;
  pageUrl: (pid?: string) => string;
  setPageAt: (idx: number, fn: (p: LayoutPage) => LayoutPage, gesture?: 'start' | 'move') => void;
}

/* ---------- datos del layout: nombre, papel y estilo ---------- */
function LayoutData({ ctx }: { ctx: Ctx }) {
  const { l, game, change } = ctx;
  const [styleOpen, setStyleOpen] = useState(false);
  return (
    <section class="panel ly-data" aria-label="Datos del layout">
      <div class="form">
        <label class="field-main">
          <span class="field-label">Nombre</span>
          <input class="input" value={l.name} onInput={e => change(x => ({ ...x, name: (e.currentTarget as HTMLInputElement).value }), 'move')}
            onFocus={() => change(x => x)} />
        </label>
        <label class="field-main">
          <span class="field-label">Papel</span>
          <select class="input" value={paperOf(l)} onChange={e => change(x => ({ ...x, paper: (e.currentTarget as HTMLSelectElement).value as Paper }))}>
            {Object.entries(PAPERS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <span class="field-hint">Tamaño al imprimir y de las páginas en blanco.</span>
        </label>
        <div class="field-main">
          <span class="field-label">Estilo de texto</span>
          <div class="row">
            <span class="muted">{l.textStyle ? 'Propio de este layout' : 'El del juego'}</span>
            <button type="button" class="btn btn-sm" onClick={() => setStyleOpen(true)}><Icon name="type" size={16} />Cambiar</button>
          </div>
          <span class="field-hint">También en cada página, en «Ver con datos», con la ficha a la vista.</span>
        </div>
      </div>
      {styleOpen && (
        <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') setStyleOpen(false); }}>
          <div class="modal modal-xl" role="dialog" aria-modal="true" aria-labelledby="ly-style-title">
            <ModalClose onClick={() => setStyleOpen(false)} />
            <h2 id="ly-style-title">Estilo de texto de este layout</h2>
            <p class="muted">Solo cambia lo que quieras distinto del estilo del juego; lo demás se hereda. Afecta a todas las fichas que se ven con este layout.</p>
            <StyleEditor value={l.textStyle} inherited={effectiveTextStyle(game.textStyle)} inheritFrom="del estilo del juego"
              onChange={v => change(x => ({ ...x, textStyle: v }))} />
            <div class="row end">
              {l.textStyle && <button class="btn btn-ghost" onClick={() => change(x => ({ ...x, textStyle: undefined }))}>Usar el del juego</button>}
              <button class="btn btn-primary" onClick={() => setStyleOpen(false)}>Hecho</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Tamaño de un elemento (se actualiza al cambiar). */
function useSize<T extends HTMLElement>(): [(el: T | null) => void, { w: number; h: number }] {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    read();
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}

/** Alto disponible desde un elemento hasta el final de la ventana (para que el editor ocupe la pantalla). */
function useFillHeight<T extends HTMLElement>(): [{ current: T | null }, number | undefined] {
  const ref = useRef<T | null>(null);
  const [h, setH] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const calc = () => {
      const el = ref.current;
      if (!el || innerWidth <= 900) { setH(undefined); return; } // en el móvil, uno debajo del otro
      const top = el.getBoundingClientRect().top + scrollY;
      const pad = parseFloat(getComputedStyle(el.closest('main') ?? el).paddingBottom) || 0;
      setH(Math.max(420, innerHeight - top - pad));
    };
    scrollTo(0, 0); // el editor ocupa la ventana: se mira desde arriba
    calc();
    addEventListener('resize', calc);
    return () => removeEventListener('resize', calc);
  }, []);
  return [ref, h];
}

/* ---------- una página: lienzo (70 %) y panel (30 %) ---------- */
function PageEditor({ ctx, idx }: { ctx: Ctx; idx: number }) {
  const { game, l, images, setPageAt, change, undo, redo } = ctx;
  const page = l.pages[idx]!;
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'view'>('edit');
  const [zoom, setZoom] = useState<string>('fit');
  const [armed, setArmed] = useState<string | null>(null);
  const [styles, setStyles] = useState(false);
  const [boxRef, box] = useFillHeight<HTMLDivElement>();
  const [stageRef, stage] = useSize<HTMLDivElement>();

  const zone = page.zones.find(z => z.id === sel) ?? null;
  const fitW = (stage.w - 4) / page.width;
  const scale = zoom === 'fit' ? Math.min(2, Math.max(0.1, fitW))
    : zoom === 'page' ? Math.min(2, Math.max(0.1, Math.min(fitW, (stage.h - 4) / page.height)))
    : Number(zoom);

  const setPage = (fn: (p: LayoutPage) => LayoutPage, gesture?: 'start' | 'move') => setPageAt(idx, fn, gesture);
  const setZone = (zid: string, fn: (z: Zone) => Zone) => setPage(p => ({ ...p, zones: p.zones.map(z => (z.id === zid ? fn(z) : z)) }));

  const onDraw = (r: Rect) => {
    const f = armed ? fieldOf(game.fields, armed) ?? undefined : undefined;
    const z = newZone(r, page, f);
    setPage(p => ({ ...p, zones: [...p.zones, z] }));
    setSel(z.id);
    setArmed(null);
  };
  const removeZone = (zid: string) => { setPage(p => ({ ...p, zones: p.zones.filter(z => z.id !== zid) })); setSel(null); };
  const duplicateZone = (z: Zone) => {
    const copy: Zone = { ...z, id: shortId('z', page.zones.map(x => x.id)), ...fitInPage({ ...z, x: z.x + 12, y: z.y + 12 }, page) };
    setPage(p => ({ ...p, zones: [...p.zones, copy] }));
    setSel(copy.id);
  };

  const onKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape') { setSel(null); setArmed(null); return; }
    if (!zone) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeZone(zone.id); return; }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateZone(zone); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    setZone(zone.id, z => ({
      ...z,
      ...(e.altKey
        ? fitInPage({ x: z.x, y: z.y, w: z.w + d[0]! * step, h: z.h + d[1]! * step }, page)
        : fitInPage({ ...z, x: z.x + d[0]! * step, y: z.y + d[1]! * step }, page)),
    }));
  };

  /* vista con los datos de una ficha (o de ejemplo) */
  const gameChars = characters.value.filter(c => c.gameId === game.id).sort((a, b) => characterLabel(a).localeCompare(characterLabel(b), 'es'));
  const [previewId, setPreviewId] = useState('');
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  useEffect(() => {
    setPortrait(null);
    if (mode !== 'view' || !previewId) return;
    let alive = true;
    db().repos.portraits.get(previewId).then(p => { if (alive) setPortrait(p); }).catch(() => {});
    return () => { alive = false; };
  }, [previewId, mode]);
  const previewValues = useMemo(() => {
    const c = gameChars.find(x => x.id === previewId);
    return c ? c.values : sampleValues(game.fields);
  }, [previewId, characters.value, game.fields]);
  const style = effectiveTextStyle(game.textStyle, l.textStyle);
  const scope = useScope();

  const go = (i: number) => { if (l.pages[i]) navigate('juegos', game.id, 'layouts', l.id, l.pages[i]!.id); };
  const setModeTo = (m: 'edit' | 'view') => { setMode(m); setSel(null); setArmed(null); if (m === 'edit') setStyles(false); };

  return (
    <div class="ly-edit" ref={boxRef} style={box ? { height: `${box}px` } : undefined}>
      <div class={`ly-stage ${mode === 'view' ? 'ly-stage-view' : ''}`} ref={stageRef}>
        {stage.w > 0 && (mode === 'edit'
          ? <LayoutCanvas page={page} image={images[page.id]} fields={game.fields} scale={scale} selected={sel}
              onSelect={setSel} onPage={setPage} onDraw={onDraw} onKey={onKey} />
          : <>
              <SheetStyle style={style} scope={scope} />
              <SheetPage page={page} image={images[page.id]} fields={game.fields} values={previewValues} portrait={portrait}
                mode="view" scale={scale} scope={scope} baseSize={baseFontSize(style)} />
            </>)}
      </div>

      <aside class="ly-panel" aria-label="Panel del editor" onKeyDown={e => { if (e.key === 'Escape') { setSel(null); setArmed(null); } }}>
        <div class="ly-panel-fixed">
          <div class="row">
            <a class="btn btn-sm btn-ghost" href={ctx.pageUrl()}><Icon name="back" size={16} />Volver a páginas</a>
            <span class="grow" />
            {ctx.undoRedo}
          </div>
          <div class="ly-panel-title">
            <span class="muted small">{l.name}</span>
          </div>
          <div class="row ly-pager" role="group" aria-label="Página">
            <IconButton icon="left" label="Página anterior" disabled={idx === 0} onClick={() => go(idx - 1)} />
            <select class="input input-sm grow" aria-label="Página que se edita" value={page.id}
              onChange={e => go(l.pages.findIndex(p => p.id === (e.currentTarget as HTMLSelectElement).value))}>
              {l.pages.map((p, i) => <option key={p.id} value={p.id}>{i + 1} de {l.pages.length} · {pageName(p, i)}</option>)}
            </select>
            <IconButton icon="right" label="Página siguiente" disabled={idx === l.pages.length - 1} onClick={() => go(idx + 1)} />
          </div>
          <div class="seg ly-modes" role="group" aria-label="Modo">
            <button type="button" class={mode === 'edit' ? 'on' : ''} aria-pressed={mode === 'edit'} onClick={() => setModeTo('edit')}><Icon name="edit" size={16} />Editar zonas</button>
            <button type="button" class={mode === 'view' ? 'on' : ''} aria-pressed={mode === 'view'} onClick={() => setModeTo('view')}><Icon name="eye" size={16} />Ver con datos</button>
          </div>
          <div class="row">
            <select class="input input-sm ly-zoom" aria-label="Zoom" value={zoom} onChange={e => setZoom((e.currentTarget as HTMLSelectElement).value)}>
              {ZOOMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
            <span class="grow" />
            {mode === 'view' && (
              <button type="button" class={`btn btn-sm ${styles ? 'btn-primary' : ''}`} aria-pressed={styles} onClick={() => setStyles(!styles)}>
                <Icon name="type" size={16} />Estilos
              </button>
            )}
          </div>
        </div>

        <div class="ly-panel-scroll">
          {mode === 'edit' ? (
            <>
              {zone && (
                <ZonePanel key={zone.id} zone={zone} page={page} layout={l} fields={game.fields} onClose={() => setSel(null)}
                  onChange={fn => setZone(zone.id, fn)} onRemove={() => removeZone(zone.id)} onDuplicate={() => duplicateZone(zone)} />
              )}
              <FieldList layout={l} page={page} fields={game.fields} armed={armed} onArm={k => { setArmed(k); if (k) setSel(null); }} />
            </>
          ) : styles ? (
            <div class="stack">
              <h2 class="ly-side-title">Estilos del layout</h2>
              <p class="notice small">
                Cambian <b>todas las fichas</b> que se ven con «{l.name}», no solo esta. Lo que dejes en «Heredado» se toma del estilo del juego.
              </p>
              <StyleEditor compact value={l.textStyle} inherited={effectiveTextStyle(game.textStyle)} inheritFrom="del estilo del juego"
                onChange={v => change(x => ({ ...x, textStyle: v }))} />
              <div class="row end">
                {l.textStyle && <button type="button" class="btn btn-ghost" onClick={() => change(x => ({ ...x, textStyle: undefined }))}>Usar el del juego</button>}
                <button type="button" class="btn btn-primary" onClick={() => setStyles(false)}>Hecho</button>
              </div>
            </div>
          ) : (
            <div class="stack">
              <h2 class="ly-side-title">Ver con los datos de</h2>
              <div class="ly-chars" role="group" aria-label="Ficha con la que se ve">
                <button type="button" class={`ly-char ${previewId === '' ? 'on' : ''}`} aria-pressed={previewId === ''} onClick={() => setPreviewId('')}>
                  <b>Ejemplo</b><small>el nombre de cada campo</small>
                </button>
                {gameChars.map(c => (
                  <button key={c.id} type="button" class={`ly-char ${previewId === c.id ? 'on' : ''}`} aria-pressed={previewId === c.id} onClick={() => setPreviewId(c.id)}>
                    <b>{characterLabel(c)}</b>{c.playerId && <small>{playerName(c.playerId)}</small>}
                  </button>
                ))}
              </div>
              {gameChars.length === 0 && <p class="muted small">Este juego aún no tiene fichas.</p>}
              <p class="muted small">Así se ve la ficha. Las zonas con borde gris discontinuo no se imprimen: en papel salen en blanco.</p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ---------- propiedades de la zona seleccionada ---------- */
function ZonePanel({ zone, page, layout, fields, onChange, onRemove, onDuplicate, onClose }: {
  zone: Zone; page: LayoutPage; layout: Layout; fields: FieldDef[];
  onChange: (fn: (z: Zone) => Zone) => void; onRemove: () => void; onDuplicate: () => void; onClose: () => void;
}) {
  const field = fieldOf(fields, zone.field);
  const placed = new Set(layout.pages.flatMap(p => p.zones.filter(z => z.id !== zone.id).map(z => z.field)));
  const kinds = zoneKinds(field);
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const fieldSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (!zone.field) fieldSelect.current?.focus(); }, []);

  return (
    <section class="stack zone-panel" aria-label="Zona seleccionada">
      <div class="row between">
        <h2 class="ly-side-title">Zona</h2>
        <div class="row">
          <IconButton icon="copy" label="Duplicar zona (Ctrl+D)" onClick={onDuplicate} />
          <IconButton icon="trash" label="Borrar zona (Supr)" danger onClick={onRemove} />
          <IconButton icon="close" label="Quitar la selección (Escape)" onClick={onClose} />
        </div>
      </div>
      <label class="field-main">
        <span class="field-label">Campo</span>
        <select ref={fieldSelect} class="input" value={field ? zone.field : ''}
          onChange={e => { const f = fieldOf(fields, (e.currentTarget as HTMLSelectElement).value); if (f) onChange(z => assignField(z, f)); }}>
          <option value="" disabled>{zone.field ? `Campo borrado (${zone.field})` : 'Elige un campo…'}</option>
          {groupsOf(fields).map(g => (
            <optgroup key={g} label={g}>
              {fields.filter(f => f.group === g).map(f => <option key={f.key} value={f.key}>{f.label}{placed.has(f.key) ? ' ✓' : ''}</option>)}
            </optgroup>
          ))}
        </select>
        {field?.playerEditable && <span class="field-hint">Lo edita el jugador (zona en verde).</span>}
      </label>
      {fields.length === 0 && <p class="muted small">El juego aún no tiene campos: créalos en «Campos».</p>}
      {field && kinds.length > 1 && (
        <label class="field-main">
          <span class="field-label">Se dibuja como</span>
          <select class="input" value={zone.kind} onChange={e => onChange(z => ({ ...z, kind: (e.currentTarget as HTMLSelectElement).value as Zone['kind'] }))}>
            {kinds.map(k => <option key={k} value={k}>{kindLabel(k)}{field.kind === 'steps' && k === 'text' ? ' (muestra el total)' : ''}</option>)}
          </select>
        </label>
      )}
      {zone.kind !== 'portrait' && zone.kind !== 'check' && zone.kind !== 'dot' && (
        <div class="grid2">
          <label class="field-main">
            <span class="field-label">Letra (px)</span>
            <input class="input" type="number" min={4} max={120} step={0.5} value={zone.fontSize ?? ''} placeholder="Auto"
              onChange={e => onChange(z => ({ ...z, fontSize: num((e.currentTarget as HTMLInputElement).value) }))} />
          </label>
          <label class="field-main">
            <span class="field-label">Alineación</span>
            <select class="input" value={zone.align ?? 'left'} onChange={e => onChange(z => ({ ...z, align: (e.currentTarget as HTMLSelectElement).value as Zone['align'] }))}>
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
          </label>
        </div>
      )}
      <div>
        <Toggle label="Se imprime" checked={zone.printable} onChange={v => onChange(z => ({ ...z, printable: v }))} />
        <p class="field-hint">{zone.printable ? 'Sale en papel y en el PDF.' : 'Se ve en pantalla, pero en papel sale en blanco (para rellenar a lápiz). Zona en gris.'}</p>
      </div>
      {zone.kind === 'table' && field?.table && (
        <TableZoneProps zone={zone} field={field} onChange={onChange} />
      )}
      <div>
        <div class="field-label">Posición y tamaño (px)</div>
        <div class="grid4 ly-pos">
          {(['x', 'y', 'w', 'h'] as const).map(k => (
            <label key={k} class="field-main">
              <span class="field-label">{{ x: 'X', y: 'Y', w: 'Ancho', h: 'Alto' }[k]}</span>
              <input class="input input-sm" type="number" step={1} value={zone[k]}
                onChange={e => { const v = Number((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onChange(z => ({ ...z, ...fitInPage({ ...z, [k]: v }, page) })); }} />
            </label>
          ))}
        </div>
      </div>
      <p class="muted small">Arrastra para mover; las esquinas cambian el tamaño. Flechas: mover (Mayús ×10). Alt+flechas: tamaño.</p>
    </section>
  );
}

function TableZoneProps({ zone, field, onChange }: { zone: Zone; field: FieldDef; onChange: (fn: (z: Zone) => Zone) => void }) {
  const defs = field.table!.columns;
  const shown = tableColumns(zone, field);
  const toggle = (key: string, on: boolean) => onChange(z => {
    const cur = tableColumns(z, field).map(c => ({ key: c.key, width: c.zoneWidth }));
    const next = on
      ? defs.filter(d => d.key === key || cur.some(c => c.key === d.key)).map(d => cur.find(c => c.key === d.key) ?? { key: d.key, width: d.width })
      : cur.filter(c => c.key !== key);
    return { ...z, columns: next.length ? next : cur };
  });
  return (
    <div class="stack-sm">
      <label class="field-main">
        <span class="field-label">Filas en esta zona</span>
        <input class="input input-sm" type="number" min={1} max={200} value={zone.rows ?? field.table!.rows}
          onChange={e => { const v = Math.round(Number((e.currentTarget as HTMLInputElement).value)); if (v >= 1) onChange(z => ({ ...z, rows: v })); }} />
      </label>
      <div class="field-label">Columnas</div>
      {defs.map(d => (
        <label key={d.key} class="check-row">
          <input type="checkbox" checked={shown.some(c => c.key === d.key)} onChange={e => toggle(d.key, (e.currentTarget as HTMLInputElement).checked)} />
          {d.label}
        </label>
      ))}
      <p class="field-hint">El ancho de las columnas se cambia arrastrando sus separaciones en la zona seleccionada.</p>
    </div>
  );
}

/* ---------- lista de campos para colocar (filtro usados / sin usar) ---------- */
type Use = 'all' | 'unused' | 'used';
function FieldList({ layout, page, fields, armed, onArm }: {
  layout: Layout; page: LayoutPage; fields: FieldDef[]; armed: string | null; onArm: (k: string | null) => void;
}) {
  const [use, setUse] = useState<Use>('all');
  const [q, setQ] = useState('');
  const placed = new Set(layout.pages.flatMap(p => p.zones.map(z => z.field)));
  const onPage = new Set(page.zones.map(z => z.field));
  const missing = fields.filter(f => !placed.has(f.key)).length;
  const nq = normalize(q.trim());
  const shown = fields.filter(f =>
    (use === 'all' || (use === 'used') === placed.has(f.key))
    && (!nq || normalize(f.label).includes(nq) || f.key.includes(nq)));
  return (
    <section class="stack" aria-label="Campos del juego">
      <h2 class="ly-side-title">Campos</h2>
      <p class="muted small">Arrastra sobre la página para dibujar una zona y elige su campo; o pulsa antes un campo y dibuja: la zona será de ese campo.</p>
      {armed && <p class="notice small">Dibuja ahora la zona de <b>{fieldOf(fields, armed)?.label}</b>. <button class="link-btn" onClick={() => onArm(null)}>Cancelar</button></p>}
      <div class="seg seg-sm" role="group" aria-label="Qué campos ver">
        {([['all', 'Todos'], ['unused', `Sin usar (${missing})`], ['used', 'Usados']] as const).map(([k, t]) => (
          <button key={k} type="button" class={use === k ? 'on' : ''} aria-pressed={use === k} onClick={() => setUse(k)}>{t}</button>
        ))}
      </div>
      <input class="input input-sm" type="search" placeholder="Buscar campo…" aria-label="Buscar campo" value={q} onInput={e => setQ((e.currentTarget as HTMLInputElement).value)} />
      {fields.length === 0 && <p class="muted">El juego aún no tiene campos: créalos en «Campos».</p>}
      {fields.length > 0 && shown.length === 0 && <p class="muted small">Ningún campo cumple el filtro.</p>}
      {groupsOf(shown).map(g => (
        <div key={g} class="palette-group">
          <div class="field-label">{g}</div>
          <div class="palette">
            {shown.filter(f => f.group === g).map(f => (
              <button key={f.key} type="button" class={`palette-item ${armed === f.key ? 'on' : ''} ${placed.has(f.key) ? 'placed' : ''} ${f.playerEditable ? 'player' : ''}`}
                aria-pressed={armed === f.key}
                title={placed.has(f.key) ? `Ya está en el layout${onPage.has(f.key) ? ' (en esta página)' : ''}; se puede poner más de una vez` : 'Aún no está en el layout'}
                onClick={() => onArm(armed === f.key ? null : f.key)}>
                {placed.has(f.key) && <Icon name="check" size={14} />}{f.label}<small>{kindLabel(f.kind)}</small>
              </button>
            ))}
          </div>
        </div>
      ))}
      {fields.length > 0 && <p class="muted small">{missing ? `${missing} campos aún sin colocar.` : 'Todos los campos están en el layout.'}</p>}
    </section>
  );
}
