/* Editor de un layout: páginas (con o sin imagen de plantilla) y zonas de datos encima.
 * Se guarda solo (poco después de cada cambio). Ctrl+Z deshace. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FieldDef, Game, Layout, LayoutPage, Paper, Portrait, WithId, Zone } from '@/domain/types';
import {
  PAPERS, ORIENTATION_LABEL, assignField, blankPageSize, fieldOf, fitInPage, imageKey, newZone, orientationOf,
  orphanZones, paperOf, rescalePage, shortId, tableColumns, zoneKinds, type Orientation,
} from '@/domain/layouts';
import { groupsOf, kindLabel } from '@/domain/fields';
import { characterLabel, sampleValues } from '@/domain/characters';
import { baseFontSize, effectiveTextStyle } from '@/domain/textStyle';
import { characters, db, layoutById, loaded, playerName } from '@/app/state';
import { href } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Chip, Empty, IconButton, Loading, ModalClose, PageHeader } from '@/ui/bits';
import { Tabs } from '@/ui/Tabs';
import { Toggle } from '@/ui/form';
import { confirmDialog, done, errorText, toast } from '@/ui/feedback';
import { PAGE_IMAGE, compressImage, pickImage } from '@/lib/images';
import { SheetPage } from '@/sheet/SheetPage';
import { SheetStyle, setCachedPageImage, useLayoutImages, useScope, useWidth } from '@/sheet/common';
import { StyleEditor } from '@/features/styles/StyleEditor';
import { LayoutCanvas, type Rect } from './LayoutCanvas';

type L = WithId<Layout>;
const ZOOMS = [['fit', 'Ajustar al ancho'], ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %'], ['1.5', '150 %'], ['2', '200 %']] as const;

export function LayoutEditor({ game, id }: { game: WithId<Game>; id: string }) {
  if (!loaded.value.layouts) return <Loading />;
  const remote = layoutById(id);
  if (!remote || remote.gameId !== game.id) {
    return <div class="panel"><Empty icon="image" title="Este layout no existe"><a href={href('juegos', game.id, 'layouts')}>Volver a los layouts</a></Empty></div>;
  }
  return <Editor key={id} game={game} remote={remote} />;
}

function Editor({ game, remote }: { game: WithId<Game>; remote: L }) {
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
  /** Cambia el layout. gesture 'move' = sigue un arrastre (no guarda otro paso para deshacer). */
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

  /* ---------- estado de la pantalla ---------- */
  const [pi, setPi] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'view'>('edit');
  const [zoom, setZoom] = useState<string>('fit');
  const [armed, setArmed] = useState<string | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const images = useLayoutImages(draft);
  const [wrapRef, wrapW] = useWidth<HTMLDivElement>();

  const l = draft;
  const page = l.pages[Math.min(pi, l.pages.length - 1)] ?? null;
  const pageIdx = page ? l.pages.indexOf(page) : -1;
  const zone = page?.zones.find(z => z.id === sel) ?? null;
  const scale = page ? (zoom === 'fit' ? Math.min(2, Math.max(0.1, (wrapW - 4) / page.width)) : Number(zoom)) : 1;

  const setPage = (fn: (p: LayoutPage) => LayoutPage, gesture?: 'start' | 'move') =>
    change(x => ({ ...x, pages: x.pages.map((p, i) => (i === pageIdx ? fn(p) : p)) }), gesture);
  const setZone = (zid: string, fn: (z: Zone) => Zone) => setPage(p => ({ ...p, zones: p.zones.map(z => (z.id === zid ? fn(z) : z)) }));

  /* ---------- páginas ---------- */
  const addPage = async (kind: 'image' | Orientation) => {
    const ids = l.pages.map(p => p.id);
    const pid = shortId('p', ids);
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
    setPi(l.pages.length);
    setSel(null);
    await save();
  };

  const replaceImage = async () => {
    if (!page) return;
    const file = await pickImage();
    if (!file) return;
    setBusy('Preparando la imagen…');
    try {
      const img = await compressImage(file, PAGE_IMAGE);
      await db().repos.layoutImages.set(imageKey(l.id, page.id), { image: img.dataUrl });
      setCachedPageImage(l.id, page.id, img.dataUrl);
      setPage(p => ({ ...rescalePage(p, img.width, img.height), hasImage: true }));
      await save();
      toast(page.hasImage && (img.width !== page.width || img.height !== page.height) ? 'Imagen cambiada; las zonas se han reescalado' : 'Imagen cambiada');
    } catch (e) {
      toast(`No se ha podido subir la imagen: ${errorText(e)}`, 'error');
    } finally { setBusy(''); }
  };

  const removePage = async () => {
    if (!page) return;
    const ok = await confirmDialog({
      title: `¿Quitar «${page.name}»?`,
      message: `Se quitan la página${page.hasImage ? ', su imagen' : ''} y sus ${page.zones.length} zonas. Los datos de las fichas no se tocan.`,
      confirm: 'Quitar página', danger: true,
    });
    if (!ok) return;
    change(x => ({ ...x, pages: x.pages.filter(p => p.id !== page.id) }));
    hist.current = { undo: [], redo: [] }; // la imagen se borra: no se puede deshacer
    setPi(Math.max(0, pageIdx - 1));
    setSel(null);
    await save();
    if (page.hasImage) await done(() => db().repos.layoutImages.remove(imageKey(l.id, page.id)));
  };

  const movePage = (dir: -1 | 1) => {
    const j = pageIdx + dir;
    if (j < 0 || j >= l.pages.length) return;
    change(x => {
      const pages = x.pages.slice();
      [pages[pageIdx], pages[j]] = [pages[j]!, pages[pageIdx]!];
      return { ...x, pages };
    });
    setPi(j);
  };

  /* ---------- zonas ---------- */
  const onDraw = (r: Rect) => {
    if (!page) return;
    const f = armed ? fieldOf(game.fields, armed) ?? undefined : undefined;
    const z = newZone(r, page, f);
    setPage(p => ({ ...p, zones: [...p.zones, z] }));
    setSel(z.id);
    setArmed(null);
  };
  const removeZone = (zid: string) => { setPage(p => ({ ...p, zones: p.zones.filter(z => z.id !== zid) })); setSel(null); };
  const duplicateZone = (z: Zone) => {
    if (!page) return;
    const copy: Zone = { ...z, id: shortId('z', page.zones.map(x => x.id)), ...fitInPage({ ...z, x: z.x + 12, y: z.y + 12 }, page) };
    setPage(p => ({ ...p, zones: [...p.zones, copy] }));
    setSel(copy.id);
  };

  const onKey = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape') { setSel(null); setArmed(null); return; }
    if (!zone || !page) return;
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

  /* ---------- vista previa con una ficha ---------- */
  const gameChars = characters.value.filter(c => c.gameId === game.id);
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
  }, [previewId, gameChars, game.fields]);
  const style = effectiveTextStyle(game.textStyle, l.textStyle);
  const scope = useScope();

  const orphans = orphanZones(l, game.fields).length;
  const h = hist.current;

  return (
    <>
      <PageHeader back={href('juegos', game.id, 'layouts')} title={l.name}
        chips={<><Chip color={game.color}>{game.shortName || game.name}</Chip>{game.defaultLayoutId === l.id && <Chip tone="ok">Por defecto</Chip>}</>}
        sub="Layout de ficha" />

      <section class="panel ly-bar">
        <label class="field-main ly-name">
          <span class="field-label">Nombre</span>
          <input class="input" value={l.name} onInput={e => change(x => ({ ...x, name: (e.currentTarget as HTMLInputElement).value }), 'move')}
            onFocus={() => change(x => x)} />
        </label>
        <label class="field-main">
          <span class="field-label">Papel</span>
          <select class="input" value={paperOf(l)} onChange={e => change(x => ({ ...x, paper: (e.currentTarget as HTMLSelectElement).value as Paper }))}>
            {Object.entries(PAPERS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
        </label>
        <div class="seg" role="group" aria-label="Modo">
          <button type="button" class={mode === 'edit' ? 'on' : ''} aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}><Icon name="edit" size={16} />Editar zonas</button>
          <button type="button" class={mode === 'view' ? 'on' : ''} aria-pressed={mode === 'view'} onClick={() => { setMode('view'); setSel(null); }}><Icon name="eye" size={16} />Ver con datos</button>
        </div>
        <button class="btn btn-ghost" onClick={() => setStyleOpen(true)}><Icon name="type" size={16} />Estilo de texto{l.textStyle && ' ·'}</button>
        <span class="grow" />
        <IconButton icon="undo" label="Deshacer (Ctrl+Z)" disabled={!h.undo.length} onClick={undo} />
        <IconButton icon="redo" label="Rehacer (Ctrl+Y)" disabled={!h.redo.length} onClick={redo} />
      </section>

      {orphans > 0 && (
        <p class="notice">
          Hay {orphans} {orphans === 1 ? 'zona que apunta' : 'zonas que apuntan'} a campos que ya no existen en el juego (marcadas en rojo).
          Asígnales otro campo o bórralas.
        </p>
      )}

      <div class="ly-pages">
        <Tabs label="Páginas">
          {l.pages.map((p, i) => (
            <button key={p.id} type="button" class={`tab ${i === pageIdx ? 'on' : ''}`} onClick={() => { setPi(i); setSel(null); }}>{p.name || `Página ${i + 1}`}</button>
          ))}
        </Tabs>
        <AddPageMenu onAdd={addPage} disabled={!!busy} />
      </div>

      {busy && <div class="loading"><span class="spinner" />{busy}</div>}

      {!page ? (
        <div class="panel">
          <Empty icon="image" title="Este layout aún no tiene páginas">
            Añade una página con la imagen de la plantilla (PNG o JPG; mejor escaneada recta y con buena resolución)
            o una página en blanco. Después dibuja encima las zonas de datos.
          </Empty>
        </div>
      ) : (
        <>
          <div class="row wrap ly-pagebar">
            <input class="input input-plain ly-pname" aria-label="Nombre de la página" value={page.name}
              onFocus={() => change(x => x)}
              onInput={e => { const v = (e.currentTarget as HTMLInputElement).value; setPage(p => ({ ...p, name: v }), 'move'); }} />
            <span class="muted small">{page.width} × {page.height} px · {ORIENTATION_LABEL[orientationOf(page)]}{page.hasImage ? '' : ' · sin imagen'}</span>
            <span class="grow" />
            <IconButton icon="left" label="Mover la página antes" disabled={pageIdx === 0} onClick={() => movePage(-1)} />
            <IconButton icon="right" label="Mover la página después" disabled={pageIdx === l.pages.length - 1} onClick={() => movePage(1)} />
            <button class="btn btn-sm btn-ghost" onClick={replaceImage} disabled={!!busy}><Icon name="image" size={16} />{page.hasImage ? 'Cambiar imagen' : 'Poner imagen'}</button>
            <IconButton icon="trash" label="Quitar página" danger onClick={removePage} />
            <select class="input input-sm ly-zoom" aria-label="Zoom" value={zoom} onChange={e => setZoom((e.currentTarget as HTMLSelectElement).value)}>
              {ZOOMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </div>

          <div class={`ly-work ${mode === 'view' ? 'ly-work-view' : ''}`}>
            <div class="ly-canvas-wrap" ref={wrapRef}>
              {wrapW > 0 && (mode === 'edit'
                ? <LayoutCanvas page={page} image={images[page.id]} fields={game.fields} scale={scale} selected={sel}
                    onSelect={setSel} onPage={setPage} onDraw={onDraw} onKey={onKey} />
                : <>
                    <SheetStyle style={style} scope={scope} />
                    <SheetPage page={page} image={images[page.id]} fields={game.fields} values={previewValues} portrait={portrait}
                      mode="view" scale={scale} scope={scope} baseSize={baseFontSize(style)} />
                  </>)}
            </div>
            <aside class="panel ly-side">
              {mode === 'view' ? (
                <div class="stack">
                  <label class="field-main">
                    <span class="field-label">Datos de</span>
                    <select class="input" value={previewId} onChange={e => setPreviewId((e.currentTarget as HTMLSelectElement).value)}>
                      <option value="">Ejemplo (el nombre de cada campo)</option>
                      {gameChars.map(c => <option key={c.id} value={c.id}>{characterLabel(c)}{c.playerId ? ` · ${playerName(c.playerId)}` : ''}</option>)}
                    </select>
                  </label>
                  <p class="muted small">
                    Así se ve la ficha. Las zonas con borde azul discontinuo no se imprimen: en papel salen en blanco.
                  </p>
                </div>
              ) : zone ? (
                <ZonePanel key={zone.id} zone={zone} page={page} layout={l} fields={game.fields}
                  onChange={fn => setZone(zone.id, fn)} onRemove={() => removeZone(zone.id)} onDuplicate={() => duplicateZone(zone)} />
              ) : (
                <FieldPalette layout={l} page={page} fields={game.fields} armed={armed} onArm={setArmed} />
              )}
            </aside>
          </div>
        </>
      )}

      {styleOpen && (
        <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') setStyleOpen(false); }}>
          <div class="modal modal-xl" role="dialog" aria-modal="true" aria-labelledby="ly-style-title">
            <ModalClose onClick={() => setStyleOpen(false)} />
            <h2 id="ly-style-title">Estilo de texto de este layout</h2>
            <p class="muted">Solo cambia lo que quieras distinto del estilo del juego; lo demás se hereda.</p>
            <StyleEditor value={l.textStyle} inherited={effectiveTextStyle(game.textStyle)} inheritFrom="del estilo del juego"
              onChange={v => change(x => ({ ...x, textStyle: v }))} />
            <div class="row end">
              {l.textStyle && <button class="btn btn-ghost" onClick={() => change(x => ({ ...x, textStyle: undefined }))}>Usar el del juego</button>}
              <button class="btn btn-primary" onClick={() => setStyleOpen(false)}>Hecho</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function AddPageMenu({ onAdd, disabled }: { onAdd: (k: 'image' | Orientation) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="user-menu">
      <button type="button" class="btn btn-sm" disabled={disabled} onClick={() => setOpen(!open)} aria-expanded={open}><Icon name="plus" size={16} />Página</button>
      {open && (
        <div class="popup" onClick={() => setOpen(false)}>
          <button class="popup-item" onClick={() => onAdd('image')}><Icon name="image" />Con imagen de plantilla…</button>
          <button class="popup-item" onClick={() => onAdd('portrait')}><Icon name="sheets" />En blanco, vertical</button>
          <button class="popup-item" onClick={() => onAdd('landscape')}><Icon name="sheetLandscape" />En blanco, horizontal</button>
        </div>
      )}
    </div>
  );
}

/* ---------- panel de una zona ---------- */
function ZonePanel({ zone, page, layout, fields, onChange, onRemove, onDuplicate }: {
  zone: Zone; page: LayoutPage; layout: Layout; fields: FieldDef[];
  onChange: (fn: (z: Zone) => Zone) => void; onRemove: () => void; onDuplicate: () => void;
}) {
  const field = fieldOf(fields, zone.field);
  const placed = new Set(layout.pages.flatMap(p => p.zones.filter(z => z.id !== zone.id).map(z => z.field)));
  const kinds = zoneKinds(field);
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const fieldSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (!zone.field) fieldSelect.current?.focus(); }, []);

  return (
    <div class="stack zone-panel">
      <div class="row between">
        <h2 class="ly-side-title">Zona</h2>
        <div class="row">
          <IconButton icon="copy" label="Duplicar zona (Ctrl+D)" onClick={onDuplicate} />
          <IconButton icon="trash" label="Borrar zona (Supr)" danger onClick={onRemove} />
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
      </label>
      {fields.length === 0 && <p class="muted small">El juego aún no tiene campos: créalos en «Campos de ficha».</p>}
      {field && kinds.length > 1 && (
        <label class="field-main">
          <span class="field-label">Se dibuja como</span>
          <select class="input" value={zone.kind} onChange={e => onChange(z => ({ ...z, kind: (e.currentTarget as HTMLSelectElement).value as Zone['kind'] }))}>
            {kinds.map(k => <option key={k} value={k}>{kindLabel(k)}{field.kind === 'steps' && k === 'text' ? ' (muestra el total)' : ''}</option>)}
          </select>
        </label>
      )}
      <div class="grid2">
        {zone.kind !== 'portrait' && zone.kind !== 'check' && zone.kind !== 'dot' && (
          <label class="field-main">
            <span class="field-label">Letra (px)</span>
            <input class="input" type="number" min={4} max={120} step={0.5} value={zone.fontSize ?? ''} placeholder="Auto"
              onChange={e => onChange(z => ({ ...z, fontSize: num((e.currentTarget as HTMLInputElement).value) }))} />
          </label>
        )}
        {zone.kind !== 'portrait' && zone.kind !== 'check' && zone.kind !== 'dot' && (
          <label class="field-main">
            <span class="field-label">Alineación</span>
            <select class="input" value={zone.align ?? 'left'} onChange={e => onChange(z => ({ ...z, align: (e.currentTarget as HTMLSelectElement).value as Zone['align'] }))}>
              <option value="left">Izquierda</option>
              <option value="center">Centro</option>
              <option value="right">Derecha</option>
            </select>
          </label>
        )}
      </div>
      <div>
        <Toggle label="Se imprime" checked={zone.printable} onChange={v => onChange(z => ({ ...z, printable: v }))} />
        <p class="field-hint">{zone.printable ? 'Sale en papel y en el PDF.' : 'Se ve en pantalla, pero en papel sale en blanco (para rellenar a lápiz).'}</p>
      </div>
      {zone.kind === 'table' && field?.table && (
        <TableZoneProps zone={zone} field={field} onChange={onChange} />
      )}
      <details class="zone-pos">
        <summary class="field-label">Posición y tamaño (px)</summary>
        <div class="grid4">
          {(['x', 'y', 'w', 'h'] as const).map(k => (
            <label key={k} class="field-main">
              <span class="field-label">{{ x: 'X', y: 'Y', w: 'Ancho', h: 'Alto' }[k]}</span>
              <input class="input input-sm" type="number" step={0.5} value={zone[k]}
                onChange={e => { const v = Number((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) onChange(z => ({ ...z, ...fitInPage({ ...z, [k]: v }, page) })); }} />
            </label>
          ))}
        </div>
      </details>
      <p class="muted small">Arrastra para mover; las esquinas cambian el tamaño. Flechas: mover (Mayús ×10). Alt+flechas: tamaño.</p>
    </div>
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

/* ---------- sin zona seleccionada: campos para colocar ---------- */
function FieldPalette({ layout, page, fields, armed, onArm }: {
  layout: Layout; page: LayoutPage; fields: FieldDef[]; armed: string | null; onArm: (k: string | null) => void;
}) {
  const placed = new Set(layout.pages.flatMap(p => p.zones.map(z => z.field)));
  const onPage = new Set(page.zones.map(z => z.field));
  const missing = fields.filter(f => !placed.has(f.key));
  return (
    <div class="stack">
      <h2 class="ly-side-title">Dibujar zonas</h2>
      <p class="muted small">
        Arrastra sobre la página para dibujar una zona y elige su campo. O primero pulsa un campo de esta lista
        y después dibuja: la zona nueva será de ese campo.
      </p>
      {armed && <p class="notice small">Dibuja ahora la zona de <b>{fieldOf(fields, armed)?.label}</b>. <button class="link-btn" onClick={() => onArm(null)}>Cancelar</button></p>}
      {fields.length === 0 && <p class="muted">El juego aún no tiene campos: créalos en «Campos de ficha».</p>}
      {groupsOf(fields).map(g => (
        <div key={g} class="palette-group">
          <div class="field-label">{g}</div>
          <div class="palette">
            {fields.filter(f => f.group === g).map(f => (
              <button key={f.key} type="button" class={`palette-item ${armed === f.key ? 'on' : ''} ${placed.has(f.key) ? 'placed' : ''}`}
                title={placed.has(f.key) ? `Ya está en el layout${onPage.has(f.key) ? ' (en esta página)' : ''}; se puede poner más de una vez` : 'Aún no está en el layout'}
                onClick={() => onArm(armed === f.key ? null : f.key)}>
                {placed.has(f.key) && <Icon name="check" size={14} />}{f.label}<small>{kindLabel(f.kind)}</small>
              </button>
            ))}
          </div>
        </div>
      ))}
      {fields.length > 0 && <p class="muted small">{missing.length ? `${missing.length} campos aún sin colocar.` : 'Todos los campos están en el layout.'}</p>}
    </div>
  );
}
