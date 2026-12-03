/* Fila de pestañas. Si no caben, se desplaza en horizontal (dedo, panel táctil o flechas) y aparecen
 * flechas a los lados solo hacia donde quedan pestañas ocultas. La pestaña activa siempre se ve. */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon';

export function Tabs({ label, class: cls = '', children }: { label: string; class?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = () => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges(e => (e.left === left && e.right === right ? e : { left, right }));
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', update); };
  }, []);

  // tras cada cambio: recalcular; si cambia la pestaña activa, llevarla a la vista
  const lastOn = useRef<Element | null>(null);
  useEffect(() => {
    const el = ref.current;
    const on = el?.querySelector<HTMLElement>('.tab.on');
    if (el && on && on !== lastOn.current) {
      lastOn.current = on;
      const pad = 48;
      if (on.offsetLeft - pad < el.scrollLeft) el.scrollLeft = Math.max(0, on.offsetLeft - pad);
      else if (on.offsetLeft + on.offsetWidth + pad > el.scrollLeft + el.clientWidth) el.scrollLeft = on.offsetLeft + on.offsetWidth + pad - el.clientWidth;
    }
    update();
  });

  const go = (dir: -1 | 1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: 'smooth' });
  };

  return (
    <div class={`tabs ${cls}`}>
      {edges.left && (
        <button type="button" class="tabs-arrow tabs-arrow-l" aria-label="Ver pestañas anteriores" onClick={() => go(-1)}>
          <Icon name="left" size={18} />
        </button>
      )}
      <nav ref={ref} class="tabs-scroll" aria-label={label}>{children}</nav>
      {edges.right && (
        <button type="button" class="tabs-arrow tabs-arrow-r" aria-label="Ver más pestañas" onClick={() => go(1)}>
          <Icon name="right" size={18} />
        </button>
      )}
    </div>
  );
}
