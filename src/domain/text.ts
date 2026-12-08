/* Utilidades de texto. */

/** Minúsculas y sin acentos, para buscar y comparar ("Àlex" ≈ "alex"). */
export function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** ¿Contiene `text` todas las palabras de `query`? (sin acentos ni mayúsculas) */
export function matches(text: string, query: string): boolean {
  const t = normalize(text);
  return normalize(query).split(/\s+/).filter(Boolean).every(w => t.includes(w));
}

/**
 * Qué coincide con una búsqueda entre unos nombres relacionados, para explicarlo en la lista:
 * «aventura «La cripta»» o «aventura «La cripta» y 2 más». null si ninguno coincide (o no hay búsqueda).
 */
export function hitLabel(kind: string, names: string[], query: string): string | null {
  if (!query.trim()) return null;
  const hit = [...new Set(names.filter(n => n && matches(n, query)))];
  if (!hit.length) return null;
  return `${kind} «${hit[0]}»${hit.length > 1 ? ` y ${hit.length - 1} más` : ''}`;
}

/** Identificador legible a partir de un texto: "Vigor: reserva actual" → "vigor-reserva-actual". */
export function slugify(s: string): string {
  return normalize(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'campo';
}

/** Devuelve `base` o, si ya existe, `base-2`, `base-3`… */
export function uniqueKey(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** Ordena por nombre en español (sin distinguir acentos ni mayúsculas). */
export function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
}

/** Correo normalizado (como id de usuario). */
export function normalizeEmail(s: string): string {
  return s.trim().toLowerCase();
}

export function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

/** Iniciales para un avatar: "Laia Pérez" → "LP"; "Marta" → "M". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : parts[0]?.[0] ?? '?').toUpperCase();
}
