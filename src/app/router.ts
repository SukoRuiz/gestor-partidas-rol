/* Rutas con # (funcionan en GitHub Pages y en cualquier servidor sin configurarlo).
 * #/juegos/abc → { section: 'juegos', id: 'abc' } */
import { signal } from '@preact/signals';

export interface Route {
  section: string;
  id?: string;
  rest: string[];
}

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { section: parts[0] ?? '', id: parts[1], rest: parts.slice(2) };
}

export const route = signal<Route>(parseHash(location.hash));

addEventListener('hashchange', () => {
  route.value = parseHash(location.hash);
  // al cambiar de pantalla, arriba del todo (salvo dentro de la misma lista)
  scrollTo({ top: 0 });
});

export const href = (...parts: (string | undefined)[]) =>
  '#/' + parts.filter((p): p is string => !!p).map(encodeURIComponent).join('/');

export function navigate(...parts: (string | undefined)[]) {
  location.hash = href(...parts);
}
