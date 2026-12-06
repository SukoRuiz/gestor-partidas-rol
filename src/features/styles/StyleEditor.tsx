/* Editor del estilo de los textos de las fichas (D20): general y por elemento de Markdown, con vista previa.
 * Lo que se deja «Heredado» toma el valor de lo de arriba (del juego, o el de por defecto de la app). */
import type { ComponentChildren } from 'preact';
import type { TextElement, TextElementStyle, TextStyle } from '@/domain/types';
import { FONTS, STYLE_SAMPLE, TEXT_ELEMENTS, mergeTextStyle } from '@/domain/textStyle';
import { renderMarkdown } from '@/domain/markdown';
import { SheetStyle, useScope } from '@/sheet/common';

type Key = keyof TextElementStyle;

export function StyleEditor({ value, inherited, onChange, inheritFrom, compact = false }: {
  /** Lo que define este nivel (juego o layout). */
  value: TextStyle | undefined;
  /** Lo que hereda (por defecto de la app, o la app + el juego). */
  inherited: TextStyle;
  onChange: (v: TextStyle | undefined) => void;
  /** De dónde viene lo heredado: "del estilo del juego"… */
  inheritFrom: string;
  /** Para un panel estrecho: cada elemento en un bloque plegable y sin vista previa (la da la propia página). */
  compact?: boolean;
}) {
  const scope = useScope();
  const own: TextStyle = value ?? { base: {}, elements: {} };
  const effective = mergeTextStyle(inherited, own);

  const set = (el: 'base' | TextElement, k: Key, v: TextElementStyle[Key] | undefined) => {
    const cur = el === 'base' ? own.base : own.elements[el] ?? {};
    const next: TextElementStyle = { ...cur };
    if (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) delete next[k];
    else (next as Record<string, unknown>)[k] = v;
    const out: TextStyle = el === 'base'
      ? { base: next, elements: own.elements }
      : { base: own.base, elements: { ...own.elements, [el]: next } };
    if (el !== 'base' && Object.keys(next).length === 0) delete out.elements[el];
    onChange(Object.keys(out.base).length || Object.keys(out.elements).length ? out : undefined);
  };

  const row = (el: 'base' | TextElement, label: string) => {
    const mine = el === 'base' ? own.base : own.elements[el] ?? {};
    const inh = el === 'base' ? inherited.base : inherited.elements[el] ?? {};
    const isBase = el === 'base';
    const cells: [string, ComponentChildren][] = [
      ['Tipografía', (
            <select class="input input-sm" aria-label={`${label}: tipografía`} value={mine.fontFamily ?? ''}
              onChange={e => set(el, 'fontFamily', (e.currentTarget as HTMLSelectElement).value || undefined)}>
              <option value="">{inherit(FONTS.find(f => f.id === inh.fontFamily)?.label.split(' (')[0])}</option>
              {FONTS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
      )],
      ['Tamaño', (
            <NumberBox label={`${label}: tamaño`} value={mine.fontSize} placeholder={inh.fontSize} step={isBase ? 0.5 : 0.05}
              min={isBase ? 5 : 0.3} max={isBase ? 40 : 4} onChange={v => set(el, 'fontSize', v)} />
      )],
      ['Color', (
            <ColorBox label={`${label}: color`} value={mine.color} inherited={inh.color} onChange={v => set(el, 'color', v)} />
      )],
      ['Peso', (
            <select class="input input-sm" aria-label={`${label}: peso`} value={mine.fontWeight ? String(mine.fontWeight) : ''}
              onChange={e => set(el, 'fontWeight', Number((e.currentTarget as HTMLSelectElement).value) || undefined)}>
              <option value="">{inherit(inh.fontWeight ? (inh.fontWeight >= 600 ? 'negrita' : 'normal') : undefined)}</option>
              <option value="400">Normal</option>
              <option value="600">Seminegrita</option>
              <option value="800">Negrita</option>
            </select>
      )],
      ['Estilo', (
            <select class="input input-sm" aria-label={`${label}: estilo`} value={mine.fontStyle ?? ''}
              onChange={e => set(el, 'fontStyle', ((e.currentTarget as HTMLSelectElement).value || undefined) as TextElementStyle['fontStyle'])}>
              <option value="">{inherit(inh.fontStyle === 'italic' ? 'cursiva' : inh.fontStyle ? 'normal' : undefined)}</option>
              <option value="normal">Normal</option>
              <option value="italic">Cursiva</option>
            </select>
      )],
      ['Mayúsculas', (
            <select class="input input-sm" aria-label={`${label}: mayúsculas`} value={mine.textTransform ?? ''}
              onChange={e => set(el, 'textTransform', ((e.currentTarget as HTMLSelectElement).value || undefined) as TextElementStyle['textTransform'])}>
              <option value="">{inherit(inh.textTransform ? TRANSFORM[inh.textTransform] : undefined)}</option>
              {Object.entries(TRANSFORM).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
      )],
      [isBase ? 'Interlineado' : 'Espacio antes', isBase
        ? <NumberBox label={`${label}: interlineado`} value={mine.lineHeight} placeholder={inh.lineHeight} step={0.05} min={0.8} max={3} onChange={v => set(el, 'lineHeight', v)} />
        : <NumberBox label={`${label}: espacio antes`} value={mine.marginTop} placeholder={inh.marginTop} step={0.05} min={0} max={3} onChange={v => set(el, 'marginTop', v)} />],
      ['Espacio después', !isBase && <NumberBox label={`${label}: espacio después`} value={mine.marginBottom} placeholder={inh.marginBottom} step={0.05} min={0} max={3} onChange={v => set(el, 'marginBottom', v)} />],
    ];
    if (compact) {
      return (
        <details key={el} class="style-block" open={isBase}>
          <summary class="field-label">{label}</summary>
          <div class="grid2">
            {cells.filter(([, n]) => n).map(([h, n]) => <label key={h} class="field-main"><span class="field-label">{h}</span>{n}</label>)}
          </div>
        </details>
      );
    }
    return (
      <tr key={el}>
        <th scope="row">{label}</th>
        {cells.map(([h, n]) => <td key={h}>{n}</td>)}
      </tr>
    );
  };

  if (compact) {
    return (
      <div class="style-editor style-compact">
        {row('base', 'Texto general')}
        {TEXT_ELEMENTS.map(e => row(e.id, e.label))}
        <p class="muted small">Lo que dejas en «Heredado» se toma {inheritFrom}.</p>
      </div>
    );
  }
  return (
    <div class="style-editor">
      <SheetStyle style={effective} scope={scope} />
      <div class="table-wrap">
        <table class="table style-table">
          <thead>
            <tr>
              <th />
              <th>Tipografía</th><th title="Texto general: px. Elementos: proporción del texto general (1 = igual)">Tamaño</th>
              <th>Color</th><th>Peso</th><th>Estilo</th><th>Mayúsculas</th>
              <th title="Texto general: interlineado. Elementos: espacio antes, en proporción a la letra">Interlineado / antes</th>
              <th>Después</th>
            </tr>
          </thead>
          <tbody>
            {row('base', 'Texto general')}
            {TEXT_ELEMENTS.map(e => row(e.id, e.label))}
          </tbody>
        </table>
      </div>
      <p class="muted small">
        Lo que dejas en «Heredado» se toma {inheritFrom}.
        El tamaño del texto general es el de partida: cada zona lo reduce si el texto no cabe.
      </p>
      <div class="style-preview">
        <div class="field-label">Vista previa</div>
        <div class={`sheet-page style-sample ${scope}`}>
          <div class="md" style={{ fontSize: `${effective.base.fontSize ?? 13}px` }} dangerouslySetInnerHTML={{ __html: renderMarkdown(STYLE_SAMPLE) }} />
        </div>
      </div>
    </div>
  );
}

const TRANSFORM: Record<NonNullable<TextElementStyle['textTransform']>, string> = { none: 'Normal', uppercase: 'MAYÚSCULAS', smallCaps: 'Versalitas' };
const inherit = (v: string | undefined) => (v ? `Heredado (${v})` : 'Heredado');

function NumberBox({ label, value, placeholder, step, min, max, onChange }: {
  label: string; value: number | undefined; placeholder: number | undefined; step: number; min: number; max: number; onChange: (v: number | undefined) => void;
}) {
  return (
    <input class="input input-sm input-num" type="number" aria-label={label} step={step} min={min} max={max}
      value={value ?? ''} placeholder={placeholder === undefined ? '—' : String(placeholder)}
      onChange={e => {
        const s = (e.currentTarget as HTMLInputElement).value;
        onChange(s === '' ? undefined : Math.min(max, Math.max(min, Number(s))));
      }} />
  );
}

function ColorBox({ label, value, inherited, onChange }: { label: string; value: string | undefined; inherited: string | undefined; onChange: (v: string | undefined) => void }) {
  return (
    <div class="row color-box">
      <input type="color" class="swatch swatch-free" aria-label={label} value={value ?? inherited ?? '#000000'}
        style={{ opacity: value ? 1 : 0.45 }} title={value ? value : `Heredado (${inherited ?? 'sin color'})`}
        onChange={e => onChange((e.currentTarget as HTMLInputElement).value)} />
      {value && <button type="button" class="link-btn small" title="Volver al heredado" onClick={() => onChange(undefined)}>×</button>}
    </div>
  );
}
