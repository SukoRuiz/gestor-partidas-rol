/* Piezas comunes para dibujar fichas: estilo de texto, imágenes de plantilla, ancho disponible y
 * editor de textos largos. */
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { Layout, TextStyle } from '@/domain/types';
import { imageKey } from '@/domain/layouts';
import { textStyleCss } from '@/domain/textStyle';
import { continueList, prefixLines, renderMarkdown, wrapSelection, type TextEdit } from '@/domain/markdown';
import { db } from '@/app/state';
import { errorText, toast } from '@/ui/feedback';
import { ModalClose } from '@/ui/bits';

/** Clase CSS única para limitar el estilo de texto a una ficha. */
export function useScope(): string {
  return `ts-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

/** Estilo de texto de una ficha (limitado a `scope`). */
export function SheetStyle({ style, scope }: { style: TextStyle; scope: string }) {
  return <style>{textStyleCss(style, `.${scope}`)}</style>;
}

/** Ancho disponible de un elemento (se actualiza al cambiar el tamaño de la ventana, y aunque el
 * elemento aparezca más tarde: `ref` es una función). */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) { setW(0); return; }
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/* ---------- imágenes de plantilla (con caché: pesan) ---------- */
const imageCache = new Map<string, Promise<string | null>>();

export function loadPageImage(layoutId: string, pageId: string): Promise<string | null> {
  const k = imageKey(layoutId, pageId);
  let p = imageCache.get(k);
  if (!p) {
    p = db().repos.layoutImages.get(k).then(d => d?.image ?? null);
    p.catch(() => imageCache.delete(k));
    imageCache.set(k, p);
  }
  return p;
}
export function setCachedPageImage(layoutId: string, pageId: string, image: string | null) {
  imageCache.set(imageKey(layoutId, pageId), Promise.resolve(image));
}

/** Imágenes de las páginas de un layout: { pageId: dataURL | null }. */
export function useLayoutImages(layout: (Layout & { id: string }) | null): Record<string, string | null> {
  const [images, setImages] = useState<Record<string, string | null>>({});
  const sig = layout ? layout.pages.map(p => `${p.id}:${p.hasImage}`).join(',') : '';
  useEffect(() => {
    if (!layout) return;
    let alive = true;
    for (const p of layout.pages) {
      if (!p.hasImage) continue;
      loadPageImage(layout.id, p.id)
        .then(img => { if (alive) setImages(m => ({ ...m, [p.id]: img })); })
        .catch(e => toast(`No se ha podido cargar la imagen de «${p.name}»: ${errorText(e)}`, 'error'));
    }
    return () => { alive = false; };
  }, [layout?.id, sig]);
  return images;
}

/* ---------- editor de textos largos (Markdown) ---------- */

const TOOLS: { label: string; title: string; css?: string; edit: (v: string, a: number, b: number) => TextEdit }[] = [
  { label: 'B', title: 'Negrita (Ctrl+B)', css: 'font-weight:800', edit: (v, a, b) => wrapSelection(v, a, b, '**') },
  { label: 'I', title: 'Cursiva (Ctrl+I)', css: 'font-style:italic', edit: (v, a, b) => wrapSelection(v, a, b, '*') },
  { label: 'H', title: 'Título', edit: (v, a, b) => prefixLines(v, a, b, () => '### ') },
  { label: '•', title: 'Lista', edit: (v, a, b) => prefixLines(v, a, b, () => '- ') },
  { label: '1.', title: 'Lista numerada', edit: (v, a, b) => prefixLines(v, a, b, i => `${i + 1}. `) },
  { label: '❝', title: 'Cita', edit: (v, a, b) => prefixLines(v, a, b, () => '> ') },
  { label: '—', title: 'Línea separadora', edit: (v, a, b) => ({ value: `${v.slice(0, a)}\n---\n${v.slice(b)}`, selStart: a + 5, selEnd: a + 5 }) },
];

/**
 * Diálogo para escribir un texto largo con formato y vista previa. Los cambios se aplican mientras
 * se escribe (con `onChange`); se cierra con «Hecho» o Escape.
 */
export function MarkdownDialog({ title, value, onChange, onClose, scope }: {
  title: string; value: string; onChange: (v: string) => void; onClose: () => void; scope: string;
}) {
  const [text, setText] = useState(value);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ta.current?.focus(); }, []);
  const apply = (e: TextEdit) => {
    setText(e.value);
    onChange(e.value);
    requestAnimationFrame(() => { ta.current?.focus(); ta.current?.setSelectionRange(e.selStart, e.selEnd); });
  };
  const tool = (t: typeof TOOLS[number]) => {
    const el = ta.current!;
    apply(t.edit(text, el.selectionStart, el.selectionEnd));
  };
  return (
    <div class="modal-bg" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div class="modal modal-xl md-dialog" role="dialog" aria-modal="true" aria-labelledby="md-title">
        <ModalClose onClick={onClose} />
        <h2 id="md-title">{title}</h2>
        <div class="md-tools" role="toolbar" aria-label="Formato">
          {TOOLS.map(t => (
            <button key={t.label} type="button" class="btn btn-sm" title={t.title} aria-label={t.title} style={t.css}
              onMouseDown={e => e.preventDefault()} onClick={() => tool(t)}>{t.label}</button>
          ))}
        </div>
        <div class="md-split">
          <textarea ref={ta} class="input md-src" value={text} aria-label={title} spellcheck
            onInput={e => { const v = (e.currentTarget as HTMLTextAreaElement).value; setText(v); onChange(v); }}
            onKeyDown={e => {
              const el = e.currentTarget as HTMLTextAreaElement;
              const mod = e.ctrlKey || e.metaKey;
              if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); tool(TOOLS[0]!); }
              else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); tool(TOOLS[1]!); }
              else if (e.key === 'Enter' && !e.shiftKey && el.selectionStart === el.selectionEnd) {
                const r = continueList(text, el.selectionStart);
                if (r) { e.preventDefault(); apply(r); }
              }
            }} />
          <div class={`md-preview ${scope}`} aria-label="Vista previa">
            <div class="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) || '<p class="muted">Vista previa</p>' }} />
          </div>
        </div>
        <p class="muted small">
          <b>**negrita**</b>, <i>*cursiva*</i>, <code># título</code>, <code>- lista</code>, <code>1. lista</code>, <code>&gt; cita</code>, <code>---</code> línea.
          Se guarda mientras escribes.
        </p>
        <div class="row end"><button class="btn btn-primary" onClick={onClose}>Hecho</button></div>
      </div>
    </div>
  );
}
