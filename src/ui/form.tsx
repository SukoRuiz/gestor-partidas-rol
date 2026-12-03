/* Campos de formulario que se guardan solos.
 *
 * Los de texto guardan al salir del campo o con Intro (no en cada tecla), y siguen los cambios que
 * lleguen de fuera (otra pestaña, otro usuario) mientras no se estén editando. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

const valueOf = (e: Event) => (e.currentTarget as HTMLInputElement).value;

interface TextProps {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  type?: 'text' | 'email' | 'number';
  class?: string;
  ariaLabel?: string;
  /** No guardar si queda vacío (vuelve al valor anterior). */
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function TextInput(p: TextProps) {
  const [draft, setDraft] = useState(p.value);
  const editing = useRef(false);
  const cancelled = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(p.value); }, [p.value]);

  const commit = () => {
    editing.current = false;
    if (cancelled.current) { cancelled.current = false; setDraft(p.value); return; }
    const v = p.multiline ? draft : draft.trim();
    if (p.required && !v) { setDraft(p.value); return; }
    if (v !== p.value) p.onCommit(v);
  };
  const common = {
    value: draft,
    placeholder: p.placeholder,
    class: `input ${p.class ?? ''}`,
    'aria-label': p.ariaLabel,
    disabled: p.disabled,
    autoFocus: p.autoFocus,
    onFocus: () => { editing.current = true; },
    onInput: (e: Event) => setDraft(valueOf(e)),
    onBlur: commit,
  };
  if (p.multiline) return <textarea {...common} rows={p.rows ?? 4} />;
  return (
    <input {...common} type={(p.type ?? 'text') as 'text'}
      onKeyDown={e => {
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
        if (e.key === 'Escape') { cancelled.current = true; (e.currentTarget as HTMLInputElement).blur(); }
      }} />
  );
}

/** Etiqueta + control. */
export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ComponentChildren; wide?: boolean }) {
  return (
    <div class={`field ${wide ? 'field-wide' : ''}`}>
      <label class="field-main">
        <span class="field-label">{label}</span>
        {children}
      </label>
      {hint && <span class="field-hint">{hint}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label class="toggle">
      <input type="checkbox" checked={checked} disabled={disabled}
        onChange={e => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="toggle-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Select<T extends string>(p: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  ariaLabel?: string;
  disabled?: boolean;
  class?: string;
}) {
  return (
    <select class={`input ${p.class ?? ''}`} value={p.value} aria-label={p.ariaLabel} disabled={p.disabled}
      onChange={e => p.onChange(valueOf(e) as T)}>
      {p.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/** Colores de etiqueta para elegir rápido (además del selector libre). */
export const SWATCHES = ['#c0392b', '#e67e22', '#d4ac0d', '#2e8b57', '#16a085', '#2980b9', '#8e44ad', '#c2185b', '#7f8c8d'];

export function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div class="swatches" role="radiogroup" aria-label="Color">
      {SWATCHES.map(c => (
        <button key={c} type="button" role="radio" aria-checked={c === value} class={`swatch ${c === value ? 'on' : ''}`}
          style={{ background: c }} title={c} onClick={() => onChange(c)} />
      ))}
      <input type="color" class="swatch swatch-free" value={value} title="Otro color"
        onChange={e => onChange(valueOf(e))} />
    </div>
  );
}

/** Fecha (AAAA-MM-DD) u hora (HH:MM) con el selector del navegador; guarda al cambiar. */
export function DateTimeInput({ type, value, onCommit, ariaLabel, class: cls, disabled }: {
  type: 'date' | 'time'; value: string; onCommit: (v: string) => void; ariaLabel?: string; class?: string; disabled?: boolean;
}) {
  return (
    <input type={type} class={`input ${cls ?? ''}`} value={value} aria-label={ariaLabel} disabled={disabled}
      onChange={e => { const v = valueOf(e); if (v !== value) onCommit(v); }} />
  );
}

/** Número (admite coma decimal). Guarda al salir; vacío = sin valor. */
export function NumberInput({ value, onCommit, placeholder, ariaLabel, class: cls }: {
  value: number | undefined; onCommit: (v: number | undefined) => void; placeholder?: string; ariaLabel?: string; class?: string;
}) {
  const shown = value == null ? '' : String(value);
  const [draft, setDraft] = useState(shown);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(shown); }, [shown]);
  const commit = () => {
    editing.current = false;
    const t = draft.trim().replace(',', '.');
    const n = t === '' ? undefined : Number(t);
    if (n !== undefined && !Number.isFinite(n)) { setDraft(shown); return; }
    if (n !== value) onCommit(n);
  };
  return (
    <input class={`input ${cls ?? ''}`} type="text" inputMode="decimal" value={draft} placeholder={placeholder} aria-label={ariaLabel}
      onFocus={() => { editing.current = true; }} onInput={e => setDraft(valueOf(e))} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }} />
  );
}
