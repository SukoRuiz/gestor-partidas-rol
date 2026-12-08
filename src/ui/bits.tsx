/* Piezas pequeñas de interfaz. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { initials } from '@/domain/text';
import { Icon, type IconName } from './Icon';

export function Chip({ color, children, tone }: { color?: string; children: ComponentChildren; tone?: 'ok' | 'muted' | 'danger' }) {
  return (
    <span class={`chip ${tone ? `chip-${tone}` : ''}`}>
      {color && <i class="chip-dot" style={{ background: color }} />}
      {children}
    </span>
  );
}

export function Avatar({ name, color, size = 40 }: { name: string; color?: string; size?: number }) {
  return (
    <span class="avatar" style={{ width: `${size}px`, height: `${size}px`, background: color, fontSize: `${Math.round(size * 0.38)}px` }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <Icon name={icon} size={36} />
      <h3>{title}</h3>
      {children && <div class="muted">{children}</div>}
    </div>
  );
}

export function IconButton({ icon, label, onClick, disabled, danger }: {
  icon: IconName; label: string; onClick: () => void; disabled?: boolean; danger?: boolean;
}) {
  return (
    <button type="button" class={`icon-btn ${danger ? 'icon-btn-danger' : ''}`} title={label} aria-label={label}
      disabled={disabled} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
}

/**
 * X para cerrar una ventana (arriba a la derecha). También cierra con Escape cuando el foco está fuera
 * de la ventana (p. ej. en el botón que la abrió); dentro, ya lo hace la propia ventana.
 */
export function ModalClose({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef({ onClick, disabled });
  latest.current = { onClick, disabled };
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || latest.current.disabled) return;
      const modal = ref.current?.closest('.modal');
      const bg = modal?.parentElement;
      if (!modal || !bg || bg.contains(e.target as Node)) return;
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] === modal) latest.current.onClick(); // solo la de encima
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <button ref={ref} type="button" class="icon-btn modal-x" title="Cerrar" aria-label="Cerrar" disabled={disabled} onClick={onClick}>
      <Icon name="close" size={20} />
    </button>
  );
}

/** Cabecera de página: título, subtítulo, chips y acciones. */
export function PageHeader({ title, sub, chips, actions, back, top }: {
  title: string; sub?: ComponentChildren; chips?: ComponentChildren; actions?: ComponentChildren; back?: string;
  /** Contenido de la fila de arriba, a la derecha de «Volver» (a todo el ancho). */
  top?: ComponentChildren;
}) {
  const backLink = back && <a class="back" href={back}><Icon name="back" size={18} />Volver</a>;
  return (
    <header class="page-header">
      {top && <div class="page-header-top">{backLink}{top}</div>}
      <div class="page-header-main">
        {!top && backLink}
        {chips && <div class="row wrap">{chips}</div>}
        <h1>{title}</h1>
        {sub && <div class="muted">{sub}</div>}
      </div>
      {actions && <div class="row wrap">{actions}</div>}
    </header>
  );
}

/** Fila de cifras (debajo del título de una página). */
export function KpiRow({ children }: { children: ComponentChildren }) {
  return <div class="kpi-row">{children}</div>;
}

export function Kpi({ label, value, sub }: { label: string; value: ComponentChildren; sub?: ComponentChildren }) {
  return (
    <div class="kpi-tile">
      <small>{label}</small>
      <b>{value}</b>
      {sub ? <span class="muted small">{sub}</span> : null}
    </div>
  );
}

/** Enlace solo si hay destino (p. ej. secciones que el jugador no puede abrir); si no, texto. */
export function MaybeLink({ to, children, class: cls }: { to?: string | null; children: ComponentChildren; class?: string }) {
  return to ? <a class={cls} href={to}>{children}</a> : <span class={cls}>{children}</span>;
}

export function Loading() {
  return <div class="loading" aria-busy="true"><span class="spinner" />Cargando…</div>;
}
