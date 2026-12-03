/* Edición de una ficha: los cambios se ven al momento y se guardan poco después, cada campo por su
 * ruta ("values.clave"), así dos personas pueden tocar campos distintos a la vez sin pisarse. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Character, FieldValue, Game, Portrait, WithId } from '@/domain/types';
import { valuePatch } from '@/domain/characters';
import { db, isStaff, me } from '@/app/state';
import { done, errorText, toast } from '@/ui/feedback';
import { PORTRAIT_IMAGE, compressImage, pickImage } from '@/lib/images';
import type { PortraitActions } from '@/sheet/SheetPage';

export function useCharacterEditor(char: WithId<Character>, game: WithId<Game>) {
  const [pending, setPending] = useState<Record<string, FieldValue>>({});
  const pend = useRef(pending);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const flush = async () => {
    clearTimeout(timer.current);
    const batch = pend.current;
    const keys = Object.keys(batch);
    if (!keys.length) return;
    const paths = Object.assign({}, ...keys.map(k => valuePatch(game, k, batch[k]!))) as Record<string, unknown>;
    setSaving(true);
    const ok = await done(() => db().repos.characters.updatePaths(char.id, paths));
    setSaving(false);
    if (!ok) return;
    // quita lo guardado (si no ha cambiado mientras tanto)
    const rest = { ...pend.current };
    for (const k of keys) if (rest[k] === batch[k]) delete rest[k];
    pend.current = rest;
    setPending(rest);
  };

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (Object.keys(pend.current).length) { void flush(); e.preventDefault(); } };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); void flush(); };
  }, [char.id]);

  const setValue = (key: string, value: FieldValue) => {
    pend.current = { ...pend.current, [key]: value };
    setPending(pend.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 600);
  };

  const owner = !!me.value?.playerId && char.playerId === me.value.playerId;
  const editable = new Set(game.playerEditableKeys);
  const canEdit = (key: string) => isStaff.value || (owner && editable.has(key));

  return {
    values: { ...char.values, ...pending },
    setValue,
    canEdit,
    /** Retrato: lo cambian admin, master y el dueño de la ficha. */
    canEditPortrait: isStaff.value || owner,
    saving: saving || Object.keys(pending).length > 0,
    flush,
  };
}

/** Retrato de una ficha, en tiempo real, con sus acciones. */
export function usePortrait(characterId: string) {
  const [portrait, setPortrait] = useState<WithId<Portrait> | null>(null);
  useEffect(() => {
    setPortrait(null);
    return db().repos.portraits.watchOne(characterId, setPortrait, () => setPortrait(null));
  }, [characterId]);

  const upload = async (file: File | null) => {
    if (!file) return;
    try {
      const img = await compressImage(file, PORTRAIT_IMAGE);
      await db().repos.portraits.set(characterId, { image: img.dataUrl, fit: 'cover', x: 50, y: 50 });
    } catch (e) {
      toast(`No se ha podido guardar el retrato: ${errorText(e)}`, 'error');
    }
  };
  const actions: PortraitActions = {
    load: async () => upload(await pickImage()),
    drop: f => void upload(f),
    set: patch => void done(() => db().repos.portraits.update(characterId, patch)),
    remove: () => void done(() => db().repos.portraits.remove(characterId)),
  };
  return { portrait, actions };
}
