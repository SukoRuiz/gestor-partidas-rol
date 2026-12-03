/* Ajuste automático del tamaño de letra para que el texto quepa en su zona. */

let ctx: CanvasRenderingContext2D | null = null;

/** Línea de texto: reduce la letra (desde `base`) hasta que el texto quepa a lo ancho. */
export function fitLine(el: HTMLElement, base: number, text: string) {
  ctx ??= document.createElement('canvas').getContext('2d');
  el.style.fontSize = `${base}px`;
  if (!ctx || !text) return;
  const cs = getComputedStyle(el);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${base}px ${cs.fontFamily}`;
  const avail = el.clientWidth - 4;
  const w = ctx.measureText(text).width;
  if (w > avail && w > 0 && avail > 0) el.style.fontSize = `${Math.max(5, base * avail / w)}px`;
}

/** Caja de varias líneas: reduce la letra hasta que no se salga. */
export function fitBox(el: HTMLElement, base: number, min = 5) {
  let fs = base;
  el.style.fontSize = `${fs}px`;
  while ((el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) && fs > min) {
    fs -= 0.5;
    el.style.fontSize = `${fs}px`;
  }
}

/** Avisa cuando terminan de cargar las tipografías (cambian las medidas). */
export function onFontsReady(cb: () => void): () => void {
  let alive = true;
  void document.fonts?.ready.then(() => { if (alive) cb(); });
  const f = () => cb();
  document.fonts?.addEventListener?.('loadingdone', f);
  return () => { alive = false; document.fonts?.removeEventListener?.('loadingdone', f); };
}
