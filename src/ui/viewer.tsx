/* Controles para ver una página (ficha o layout): paso de páginas y zoom. Los mismos en la ficha y en el
 * editor de layouts (D70). */
import type { LayoutPage, Paper } from '@/domain/types';
import { paperMM } from '@/domain/layouts';
import { Icon } from './Icon';

/** Zoom 1 (100 %) = tamaño real del papel en pantalla (96 px por pulgada). 'fit' = ajustar al ancho. */
export type Zoom = number | 'fit';
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const PX_PER_MM = 96 / 25.4;
/** Escala de la página (px del layout → px de pantalla) que la muestra a tamaño real. */
export const realScale = (paper: Paper, page: LayoutPage) => (paperMM(paper, page)[0] * PX_PER_MM) / page.width;
/** Siguiente o anterior paso de zoom. */
export const stepZoom = (z: number, dir: 1 | -1) =>
  (dir > 0 ? ZOOM_STEPS.find(s => s > z + 0.005) : [...ZOOM_STEPS].reverse().find(s => s < z - 0.005)) ?? z;

/**
 * «‹ 2 de 5 · Nombre ›». Con `names`, el centro es un desplegable para saltar a cualquier página.
 */
export function PagerSeg({ index, total, name, names, selectLabel = 'Página', onGo, small }: {
  index: number; total: number; name?: string; names?: string[]; selectLabel?: string; onGo: (i: number) => void; small?: boolean;
}) {
  return (
    <div class={`seg ${small ? 'seg-sm' : ''}`} role="group" aria-label="Páginas">
      <button type="button" aria-label="Página anterior" title="Página anterior" disabled={index === 0} onClick={() => onGo(index - 1)}><Icon name="left" size={16} /></button>
      {names
        ? (
          <select class="seg-select" aria-label={selectLabel} value={index} onChange={e => onGo(Number((e.currentTarget as HTMLSelectElement).value))}>
            {names.map((n, i) => <option key={i} value={i}>{i + 1} de {total} · {n}</option>)}
          </select>
        )
        : <span class="seg-label" aria-live="polite">{index + 1} de {total}{name ? <span class="muted seg-sub">· {name}</span> : null}</span>}
      <button type="button" aria-label="Página siguiente" title="Página siguiente" disabled={index >= total - 1} onClick={() => onGo(index + 1)}><Icon name="right" size={16} /></button>
    </div>
  );
}

/**
 * «− 85 % + Ajustar». `zoom` en proporción del tamaño real (1 = 100 %); `current` es el zoom que se ve
 * (también al ajustar), para dar el paso siguiente desde ahí.
 */
export function ZoomSeg({ zoom, current, onZoom, small }: { zoom: Zoom; current: number; onZoom: (z: Zoom) => void; small?: boolean }) {
  const pct = Math.round(current * 100);
  return (
    <div class={`seg ${small ? 'seg-sm' : ''}`} role="group" aria-label="Zoom">
      <button type="button" aria-label="Reducir" title="Reducir" disabled={pct <= ZOOM_STEPS[0]! * 100} onClick={() => onZoom(stepZoom(current, -1))}><Icon name="minus" size={16} /></button>
      <button type="button" class="seg-label" title="Tamaño real (100 %)" onClick={() => onZoom(1)}>{pct} %</button>
      <button type="button" aria-label="Ampliar" title="Ampliar" disabled={pct >= ZOOM_STEPS.at(-1)! * 100} onClick={() => onZoom(stepZoom(current, 1))}><Icon name="plus" size={16} /></button>
      <button type="button" class={zoom === 'fit' ? 'on' : ''} aria-pressed={zoom === 'fit'} title="Ajustar al ancho" onClick={() => onZoom('fit')}>Ajustar</button>
    </div>
  );
}
