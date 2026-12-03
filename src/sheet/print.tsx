/* Imprimir y exportar fichas (PDF o imágenes PNG).
 *
 * Se dibujan las páginas en modo "print" (sin las zonas no imprimibles) al tamaño del papel del layout,
 * en un contenedor aparte (#print-root). Imprimir usa el diálogo del navegador; el PDF y las imágenes se
 * hacen con jsPDF, html2canvas y JSZip, que se cargan solo al usarlos. */
import { render } from 'preact';
import type { Character, Game, Layout, LayoutPage, Portrait, WithId } from '@/domain/types';
import { paperMM, paperOf, orientationOf } from '@/domain/layouts';
import { baseFontSize, effectiveTextStyle } from '@/domain/textStyle';
import { characterLabel } from '@/domain/characters';
import { slugify } from '@/domain/text';
import { db } from '@/app/state';
import { SheetPage } from './SheetPage';
import { SheetStyle, loadPageImage } from './common';

export interface PrintItem {
  character: WithId<Character>;
  game: WithId<Game>;
  layout: WithId<Layout>;
}

interface Prepared extends PrintItem {
  images: Record<string, string | null>;
  portrait: Portrait | null;
}

const MM = 96 / 25.4; // px CSS por mm

async function prepare(items: PrintItem[]): Promise<Prepared[]> {
  return Promise.all(items.map(async it => {
    const images: Record<string, string | null> = {};
    await Promise.all(it.layout.pages.filter(p => p.hasImage).map(async p => { images[p.id] = await loadPageImage(it.layout.id, p.id); }));
    const portrait = await db().repos.portraits.get(it.character.id).catch(() => null);
    return { ...it, images, portrait };
  }));
}

function PrintDoc({ items }: { items: Prepared[] }) {
  return (
    <>
      {items.map((it, n) => {
        const style = effectiveTextStyle(it.game.textStyle, it.layout.textStyle);
        const scope = `print-ts-${n}`;
        const paper = paperOf(it.layout);
        return (
          <div key={it.character.id}>
            <SheetStyle style={style} scope={scope} />
            {it.layout.pages.map(p => {
              const [wmm, hmm] = paperMM(paper, p);
              // la página entera dentro del papel, centrada
              const scale = Math.min((wmm * MM) / p.width, (hmm * MM) / p.height);
              return (
                <div key={p.id} class={`print-page ${orientationOf(p)}`} data-name={`${characterLabel(it.character)} - ${p.name}`}
                  data-w={wmm} data-h={hmm} style={{ width: `${wmm}mm`, height: `${hmm}mm` }}>
                  <SheetPage page={p} image={it.images[p.id]} fields={it.game.fields} values={it.character.values}
                    portrait={it.portrait} mode="print" scale={scale} scope={scope} baseSize={baseFontSize(style)} />
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** Dibuja las fichas en #print-root y espera a que las imágenes y las tipografías estén listas. */
async function mount(items: PrintItem[]): Promise<{ root: HTMLElement; pages: HTMLElement[]; done: () => void }> {
  const prepared = await prepare(items);
  let root = document.getElementById('print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.appendChild(root);
  }
  // tamaño del papel para el diálogo de imprimir (cada página, con su orientación)
  const papers = new Set(prepared.map(i => paperOf(i.layout)));
  const paper = papers.size === 1 ? [...papers][0]! : 'A4';
  let pageCss = document.getElementById('print-page-css');
  if (!pageCss) {
    pageCss = document.createElement('style');
    pageCss.id = 'print-page-css';
    document.head.appendChild(pageCss);
  }
  const size = paper === 'Letter' ? 'letter' : paper;
  pageCss.textContent = `@page { size: ${size} portrait; margin: 0 } @page landscape { size: ${size} landscape; margin: 0 }`;

  render(<PrintDoc items={prepared} />, root);
  await document.fonts?.ready;
  await Promise.all([...root.querySelectorAll('img')].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
  // un fotograma para que se ajusten los tamaños de letra
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const r = root;
  return { root: r, pages: [...r.querySelectorAll<HTMLElement>('.print-page')], done: () => render(null, r) };
}

/** Abre el diálogo de imprimir del navegador con las fichas. */
export async function printSheets(items: PrintItem[]) {
  const m = await mount(items);
  document.body.classList.add('printing');
  const end = () => {
    document.body.classList.remove('printing');
    m.done();
    removeEventListener('afterprint', end);
  };
  addEventListener('afterprint', end);
  window.print();
}

async function rasterize(pages: HTMLElement[], onProgress?: (n: number, total: number) => void) {
  const { default: html2canvas } = await import('html2canvas-pro');
  document.body.classList.add('exporting');
  try {
    const out: { canvas: HTMLCanvasElement; el: HTMLElement }[] = [];
    for (const [i, el] of pages.entries()) {
      onProgress?.(i + 1, pages.length);
      // ~200 ppp
      const canvas = await html2canvas(el, { scale: 200 / 96, backgroundColor: '#ffffff', logging: false, useCORS: true });
      out.push({ canvas, el });
    }
    return out;
  } finally {
    document.body.classList.remove('exporting');
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileBase = (items: PrintItem[]) =>
  items.length === 1 ? slugify(characterLabel(items[0]!.character)) : 'fichas';

/** Descarga las fichas en un PDF (una hoja por página, a su tamaño de papel). */
export async function exportPdf(items: PrintItem[], onProgress?: (n: number, total: number) => void) {
  const m = await mount(items);
  try {
    const shots = await rasterize(m.pages, onProgress);
    const { jsPDF } = await import('jspdf');
    let pdf: InstanceType<typeof jsPDF> | null = null;
    for (const { canvas, el } of shots) {
      const w = Number(el.dataset.w), h = Number(el.dataset.h);
      const o = w > h ? 'landscape' : 'portrait';
      if (!pdf) pdf = new jsPDF({ orientation: o, unit: 'mm', format: [w, h], compress: true });
      else pdf.addPage([w, h], o);
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, w, h);
    }
    if (pdf) download(pdf.output('blob'), `${fileBase(items)}.pdf`);
  } finally {
    m.done();
  }
}

/** Descarga las páginas como imágenes PNG (si son varias, en un .zip). */
export async function exportImages(items: PrintItem[], onProgress?: (n: number, total: number) => void) {
  const m = await mount(items);
  try {
    const shots = await rasterize(m.pages, onProgress);
    const blobs = await Promise.all(shots.map(s => new Promise<Blob>((res, rej) => s.canvas.toBlob(b => (b ? res(b) : rej(new Error('No se ha podido crear la imagen'))), 'image/png'))));
    if (blobs.length === 1) {
      download(blobs[0]!, `${slugify(shots[0]!.el.dataset.name ?? 'ficha')}.png`);
      return;
    }
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const used = new Set<string>();
    blobs.forEach((b, i) => {
      let n = slugify(shots[i]!.el.dataset.name ?? `pagina-${i + 1}`);
      while (used.has(n)) n += '-2';
      used.add(n);
      zip.file(`${n}.png`, b);
    });
    download(await zip.generateAsync({ type: 'blob' }), `${fileBase(items)}.zip`);
  } finally {
    m.done();
  }
}

/** Layout con el que se ve una ficha: el elegido, el de por defecto del juego o el primero. */
export function layoutFor(game: Game, layouts: WithId<Layout>[], preferred?: string): WithId<Layout> | null {
  const own = layouts.filter(l => l.pages.length > 0);
  return own.find(l => l.id === preferred) ?? own.find(l => l.id === game.defaultLayoutId) ?? own[0] ?? null;
}

export type { LayoutPage };
