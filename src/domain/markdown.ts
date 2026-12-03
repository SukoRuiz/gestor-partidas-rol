/* Markdown mínimo para los textos largos de las fichas: títulos (#, ##, ###), negrita, cursiva,
 * tachado, código, listas (también anidadas y numeradas), citas y líneas separadoras.
 * Devuelve HTML seguro: todo el texto se escapa antes de dar formato. */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(s: string): string {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(?!\s)(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?!\s)(.+?)__/g, '<strong>$1</strong>')
    .replace(/\*(?!\s)([^*]+?)\*/g, '<em>$1</em>')
    .replace(/(^|[\s(¡¿"«])_(?!\s)([^_]+?)_(?=$|[\s.,;:!?)"»])/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>');
}

export function renderMarkdown(src: string): string {
  const lines = (src || '').replace(/\r/g, '').split('\n');
  let html = '';
  let para: string[] = [];
  const stack: { type: 'ul' | 'ol'; indent: number }[] = [];
  const flush = () => {
    if (para.length) { html += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; }
  };
  const closeTo = (indent: number) => {
    while (stack.length && stack[stack.length - 1]!.indent > indent) html += `</li></${stack.pop()!.type}>`;
  };
  for (const raw of lines) {
    const line = raw.replace(/\t/g, '  ');
    let m: RegExpMatchArray | null;
    if (!line.trim()) { flush(); closeTo(-1); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); closeTo(-1); html += '<hr>'; continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flush(); closeTo(-1);
      const n = m[1]!.length;
      html += `<h${n}>${inline(m[2]!)}</h${n}>`;
      continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) { flush(); closeTo(-1); html += `<blockquote>${inline(m[1]!)}</blockquote>`; continue; }
    if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/))) {
      flush();
      const indent = m[1]!.length;
      const type = /\d/.test(m[2]!) ? 'ol' : 'ul';
      closeTo(indent);
      const top = stack[stack.length - 1];
      const start = type === 'ol' && parseInt(m[2]!, 10) !== 1 ? ` start="${parseInt(m[2]!, 10)}"` : '';
      if (!top || top.indent < indent) {
        html += `<${type}${start}><li>`;
        stack.push({ type, indent });
      } else if (top.type !== type) {
        html += `</li></${stack.pop()!.type}><${type}${start}><li>`;
        stack.push({ type, indent });
      } else {
        html += '</li><li>';
      }
      html += inline(m[3]!);
      continue;
    }
    if (stack.length && /^\s/.test(line)) { html += '<br>' + inline(line.trim()); continue; }
    closeTo(-1);
    para.push(line);
  }
  flush();
  closeTo(-1);
  return html;
}

/* ---------- ayudas para escribir Markdown en un textarea ---------- */

export interface TextEdit {
  value: string;
  selStart: number;
  selEnd: number;
}

/** Rodea la selección con una marca (negrita: '**', cursiva: '*'). */
export function wrapSelection(value: string, a: number, b: number, mark: string): TextEdit {
  const sel = value.slice(a, b) || 'texto';
  return {
    value: value.slice(0, a) + mark + sel + mark + value.slice(b),
    selStart: a + mark.length,
    selEnd: a + mark.length + sel.length,
  };
}

/** Pone un prefijo a las líneas seleccionadas ('- ', '1. ', '### ', '> '), quitando el que tuvieran. */
export function prefixLines(value: string, a: number, b: number, prefix: (i: number) => string): TextEdit {
  const start = value.lastIndexOf('\n', a - 1) + 1;
  let end = value.indexOf('\n', Math.max(b - (b > a ? 1 : 0), start));
  if (end < 0) end = value.length;
  const out = value.slice(start, end).split('\n')
    .map((l, i) => prefix(i) + l.replace(/^(\s*)([-*+]|\d+[.)]|#{1,3}|>)\s+/, '$1'))
    .join('\n');
  return { value: value.slice(0, start) + out + value.slice(end), selStart: start, selEnd: start + out.length };
}

/** Intro dentro de una lista: sigue la lista (o la termina si el elemento está vacío). null = no es una lista. */
export function continueList(value: string, pos: number): TextEdit | null {
  const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
  const m = value.slice(lineStart, pos).match(/^(\s*)([-*+]|(\d+)([.)]))\s+(.*)$/);
  if (!m) return null;
  if (!m[5]!.trim()) {
    return { value: value.slice(0, lineStart) + value.slice(pos), selStart: lineStart, selEnd: lineStart };
  }
  const bullet = m[3] ? `${+m[3] + 1}${m[4]}` : m[2]!;
  const ins = `\n${m[1]}${bullet} `;
  const p = pos + ins.length;
  return { value: value.slice(0, pos) + ins + value.slice(pos), selStart: p, selEnd: p };
}
