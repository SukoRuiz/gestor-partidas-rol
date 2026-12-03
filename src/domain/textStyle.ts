/* Estilo de los textos de las fichas (D20): el juego define uno por defecto y cada layout puede
 * cambiar lo que quiera. Se convierte en CSS limitado a la ficha que se dibuja. */
import type { TextElement, TextElementStyle, TextStyle } from './types';

/** Tipografías disponibles (incluidas en la app; ver src/ui/fonts.ts). */
export const FONTS: { id: string; label: string; css: string }[] = [
  { id: 'sans', label: 'Sans (Nunito Sans)', css: "'Nunito Sans Variable', 'Nunito Sans', system-ui, sans-serif" },
  { id: 'round', label: 'Redondeada (Fredoka)', css: "'Fredoka', system-ui, sans-serif" },
  { id: 'serif', label: 'Serif (Crimson Pro)', css: "'Crimson Pro', Georgia, serif" },
  { id: 'old', label: 'Antigua (IM Fell English)', css: "'IM Fell English', Georgia, serif" },
  { id: 'typewriter', label: 'Máquina de escribir (Special Elite)', css: "'Special Elite', 'Courier New', monospace" },
  { id: 'hand', label: 'Manuscrita (Caveat)', css: "'Caveat', 'Comic Sans MS', cursive" },
  { id: 'mono', label: 'Monoespaciada', css: "ui-monospace, 'Cascadia Mono', Consolas, monospace" },
];
export const fontCss = (id: string | undefined) => FONTS.find(f => f.id === id)?.css ?? FONTS[0]!.css;

export const TEXT_ELEMENTS: { id: TextElement; label: string; selector: string }[] = [
  { id: 'h1', label: 'Título 1 (#)', selector: 'h1' },
  { id: 'h2', label: 'Título 2 (##)', selector: 'h2' },
  { id: 'h3', label: 'Título 3 (###)', selector: 'h3' },
  { id: 'strong', label: 'Negrita (**)', selector: 'strong' },
  { id: 'em', label: 'Cursiva (*)', selector: 'em' },
  { id: 'list', label: 'Listas (- o 1.)', selector: 'ul, ol' },
  { id: 'quote', label: 'Cita (>)', selector: 'blockquote' },
  { id: 'hr', label: 'Línea (---)', selector: 'hr' },
];

export const DEFAULT_TEXT_STYLE: TextStyle = {
  base: { fontFamily: 'sans', fontSize: 13, color: '#1d1a16', lineHeight: 1.25 },
  elements: {
    h1: { fontSize: 1.45, fontWeight: 800, marginTop: 0.3, marginBottom: 0.2 },
    h2: { fontSize: 1.25, fontWeight: 800, marginTop: 0.3, marginBottom: 0.15 },
    h3: { fontSize: 1.1, fontWeight: 700, marginTop: 0.25, marginBottom: 0.1 },
    strong: { fontWeight: 800 },
    em: { fontStyle: 'italic' },
    list: { marginTop: 0.15, marginBottom: 0.15 },
    quote: { fontStyle: 'italic', color: '#5a5048' },
    hr: { color: '#8a7f74' },
  },
};

/** Ejemplo para la vista previa del editor de estilos. */
export const STYLE_SAMPLE = `# Título
## Subtítulo
### Apartado
Texto normal con **negrita** y *cursiva*.
- Primer elemento
- Segundo elemento
  - Anidado
1. Uno
2. Dos
> Una cita o nota
---
Después de la línea.`;

/** Une estilos: cada uno sustituye lo que define del anterior. */
export function mergeTextStyle(...styles: (TextStyle | undefined)[]): TextStyle {
  const out: TextStyle = { base: {}, elements: {} };
  for (const s of styles) {
    if (!s) continue;
    out.base = { ...out.base, ...clean(s.base) };
    for (const [k, v] of Object.entries(s.elements ?? {}) as [TextElement, TextElementStyle][]) {
      out.elements[k] = { ...out.elements[k], ...clean(v) };
    }
  }
  return out;
}
/** Quita las propiedades vacías (undefined, '') para que no tapen las heredadas. */
function clean(s: TextElementStyle | undefined): TextElementStyle {
  return Object.fromEntries(Object.entries(s ?? {}).filter(([, v]) => v !== undefined && v !== '')) as TextElementStyle;
}

/** Estilo efectivo de una ficha: el de por defecto, el del juego y el del layout. */
export const effectiveTextStyle = (game?: TextStyle, layout?: TextStyle) => mergeTextStyle(DEFAULT_TEXT_STYLE, game, layout);

const COLOR = /^#[0-9a-f]{3,8}$/i;
const num = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;

function decls(s: TextElementStyle, isBase: boolean): string[] {
  const d: string[] = [];
  if (s.fontFamily) d.push(`font-family:${fontCss(s.fontFamily)}`);
  // en la base, el tamaño lo pone cada zona (se ajusta para que quepa); en los elementos es relativo
  const fs = num(s.fontSize, 0.3, 4);
  if (!isBase && fs !== undefined) d.push(`font-size:${fs}em`);
  if (s.color && COLOR.test(s.color)) d.push(`color:${s.color}`);
  const fw = num(s.fontWeight, 100, 900);
  if (fw !== undefined) d.push(`font-weight:${Math.round(fw / 100) * 100}`);
  if (s.fontStyle === 'italic' || s.fontStyle === 'normal') d.push(`font-style:${s.fontStyle}`);
  if (s.textTransform === 'uppercase') d.push('text-transform:uppercase');
  if (s.textTransform === 'smallCaps') d.push('font-variant:small-caps');
  if (s.textTransform === 'none') d.push('text-transform:none', 'font-variant:normal');
  const lh = num(s.lineHeight, 0.8, 3);
  if (lh !== undefined) d.push(`line-height:${lh}`);
  const mt = num(s.marginTop, 0, 3);
  if (mt !== undefined) d.push(`margin-top:${mt}em`);
  const mb = num(s.marginBottom, 0, 3);
  if (mb !== undefined) d.push(`margin-bottom:${mb}em`);
  return d;
}

/**
 * CSS de un estilo, limitado a `scope` (p. ej. '.sheet-abc'). La base se aplica a todas las zonas de
 * la ficha; los elementos, a los textos largos (`.md`). Solo admite valores conocidos (colores #rgb,
 * números con límites y tipografías de la lista), así que no se puede inyectar CSS.
 */
export function textStyleCss(style: TextStyle, scope: string): string {
  const rules: string[] = [];
  const base = decls(style.base, true);
  if (base.length) rules.push(`${scope}{${base.join(';')}}`);
  for (const el of TEXT_ELEMENTS) {
    const s = style.elements[el.id];
    if (!s) continue;
    const d = decls(s, false);
    if (el.id === 'hr' && s.color && COLOR.test(s.color)) d.push(`border-color:${s.color}`);
    if (d.length) rules.push(el.selector.split(',').map(x => `${scope} .md ${x.trim()}`).join(',') + `{${d.join(';')}}`);
  }
  return rules.join('\n');
}

/** Tamaño de letra de partida de los textos largos. */
export const baseFontSize = (style: TextStyle) => num(style.base.fontSize, 5, 40) ?? 13;
