/* Fotos de las sesiones: se cargan de una en una al verse (pesan) y se amplían en un visor. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { db } from '@/app/state';
import { Icon } from '@/ui/Icon';
import { ModalClose } from '@/ui/bits';

/** Fotos ya cargadas (id → imagen), para no volver a leerlas al cambiar de pantalla. */
const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

export function loadPhoto(id: string): Promise<string | null> {
  if (cache.has(id)) return Promise.resolve(cache.get(id)!);
  let p = pending.get(id);
  if (!p) {
    p = db().repos.sessionImages.get(id)
      .then(d => d?.image ?? null)
      .catch(() => null)
      .then(img => { cache.set(id, img); pending.delete(id); return img; });
    pending.set(id, p);
  }
  return p;
}
/** Para una foto recién subida: ya se tiene la imagen. */
export const rememberPhoto = (id: string, image: string) => cache.set(id, image);

/** Una foto: se carga cuando aparece en pantalla. `src` = imagen ya conocida (p. ej. aún sin subir). */
export function Photo({ id, src, alt, onClick }: { id: string; src?: string; alt: string; onClick?: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [img, setImg] = useState<string | null | undefined>(src ?? cache.get(id));
  useEffect(() => {
    if (src) { setImg(src); return; }
    if (cache.has(id)) { setImg(cache.get(id)); return; }
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      void loadPhoto(id).then(x => { if (alive) setImg(x); });
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, [id, src]);
  return (
    <button ref={ref} type="button" class="photo" onClick={onClick} disabled={!img} title={img === null ? 'Foto no disponible' : 'Ampliar'} aria-label={`${alt}: ampliar`}>
      {img ? <img src={img} alt={alt} loading="lazy" /> : img === null ? <Icon name="image" size={22} /> : <span class="spinner" />}
    </button>
  );
}

/** Rejilla de fotos con visor. */
export function PhotoGrid({ ids, label }: { ids: string[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!ids.length) return null;
  return (
    <>
      <div class="photos" role="list" aria-label={`Fotos: ${label}`}>
        {ids.map((id, i) => <div key={id} role="listitem"><Photo id={id} alt={`Foto ${i + 1} de ${label}`} onClick={() => setOpen(i)} /></div>)}
      </div>
      {open !== null && <PhotoViewer ids={ids} start={open} label={label} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Visor a pantalla casi completa, con anterior/siguiente (también con las flechas del teclado). */
export function PhotoViewer({ ids, start, label, onClose, srcs }: {
  ids: string[]; start: number; label: string; onClose: () => void; srcs?: Record<string, string>;
}) {
  const [i, setI] = useState(start);
  const [img, setImg] = useState<string | null | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const id = ids[i]!;
  useEffect(() => {
    const known = srcs?.[id];
    if (known) { setImg(known); return; }
    setImg(cache.get(id));
    let alive = true;
    void loadPhoto(id).then(x => { if (alive) setImg(x); });
    return () => { alive = false; };
  }, [id]);
  useLayoutEffect(() => { box.current?.focus(); }, []);
  const go = (d: number) => setI(x => (x + d + ids.length) % ids.length);
  return (
    <div class="modal-bg viewer-bg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => {
        // sin propagar: el visor puede estar dentro de otra ventana (la de la sesión)
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
        if (e.key === 'ArrowLeft') go(-1);
        if (e.key === 'ArrowRight') go(1);
      }}>
      <div class="modal viewer" role="dialog" aria-modal="true" aria-label={`Foto ${i + 1} de ${ids.length} · ${label}`} tabIndex={-1} ref={box}>
        <ModalClose onClick={onClose} />
        <div class="viewer-img">
          {img ? <img src={img} alt={`Foto ${i + 1} de ${label}`} /> : img === null ? <p class="muted">Foto no disponible</p> : <span class="spinner" />}
        </div>
        {ids.length > 1 && (
          <div class="row between">
            <button type="button" class="btn" onClick={() => go(-1)} aria-label="Foto anterior"><Icon name="left" size={18} />Anterior</button>
            <span class="muted small">{i + 1} de {ids.length}</span>
            <button type="button" class="btn" onClick={() => go(1)} aria-label="Foto siguiente">Siguiente<Icon name="right" size={18} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
