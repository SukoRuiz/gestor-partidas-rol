/* Datos de contacto, enlaces y paso de los datos antiguos al formato con datos privados de master (D58). */
import type { AdventureLink } from './types';
import { isValidEmail } from './text';

/** Separa un contacto antiguo de texto libre: lo que parece un correo va a «correo»; el resto, a «teléfono». */
export function splitContact(text: string): { email: string; phone: string } {
  const parts = text.split(/[\s,;/|]+/).map(s => s.trim()).filter(Boolean);
  const email = parts.find(p => isValidEmail(p)) ?? '';
  const rest = email ? text.replace(email, ' ') : text;
  const phone = rest.replace(/^[\s,;/|·-]+|[\s,;/|·-]+$/g, '').replace(/\s{2,}/g, ' ');
  return { email: email.toLowerCase(), phone };
}

/**
 * Enlace web válido (solo http y https: nada de `javascript:` ni archivos locales). Sin protocolo, se
 * le pone https://. Devuelve el enlace limpio o null si no es válido.
 */
export function cleanUrl(text: string): string | null {
  let s = text.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** Texto corto para mostrar un enlace: su descripción o, si no tiene, el dominio. */
export function linkTitle(l: AdventureLink): string {
  if (l.description.trim()) return l.description.trim();
  try { return new URL(l.url).hostname.replace(/^www\./, ''); } catch { return l.url; }
}

/** Enlaces limpios: sin vacíos ni repetidos, y solo los válidos. */
export function cleanLinks(links: AdventureLink[]): AdventureLink[] {
  const seen = new Set<string>();
  const out: AdventureLink[] = [];
  for (const l of links) {
    const url = cleanUrl(l.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, description: l.description.trim() });
  }
  return out;
}
