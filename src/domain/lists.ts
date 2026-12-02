/* Listas editables (config/lists). */
import type { ListName, ListOption, ListsConfig } from './types';
import { slugify, uniqueKey } from './text';

export const LIST_LABELS: Record<ListName, { title: string; help: string }> = {
  adventureDurations: { title: 'Duración de las aventuras', help: 'One-shot, aventura corta, campaña…' },
  adventureOrigins: { title: 'Origen de las aventuras', help: 'Publicada, homebrew…' },
};

export const DEFAULT_LISTS: Pick<ListsConfig, ListName> = {
  adventureDurations: [
    { id: 'one-shot', label: 'One-shot' },
    { id: 'aventura-corta', label: 'Aventura corta' },
    { id: 'campana', label: 'Campaña' },
    { id: 'sandbox', label: 'Sandbox' },
  ],
  adventureOrigins: [
    { id: 'publicada', label: 'Publicada' },
    { id: 'homebrew', label: 'Homebrew' },
  ],
};

/** Añade una opción con id estable a partir de su nombre. */
export function addOption(list: ListOption[], label: string): ListOption[] {
  const l = label.trim();
  if (!l) return list;
  return [...list, { id: uniqueKey(slugify(l), list.map(o => o.id)), label: l }];
}

/** Renombra una opción (el id no cambia: los datos que la usan siguen apuntando a ella). */
export function renameOption(list: ListOption[], id: string, label: string): ListOption[] {
  const l = label.trim();
  return l ? list.map(o => (o.id === id ? { ...o, label: l } : o)) : list;
}

export function moveOption(list: ListOption[], id: string, dir: -1 | 1): ListOption[] {
  const i = list.findIndex(o => o.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
