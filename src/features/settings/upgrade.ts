/* Puesta al día de los datos que ya hay en la base de datos al formato con datos privados de master (D58):
 * notas de aventuras y sesiones → colecciones solo para masters, y contacto de texto libre → correo y teléfono.
 * Se hace sola, una vez, en cuanto entra alguien que puede ver los datos de master. Usa la misma
 * conversión que las copias de seguridad antiguas (domain/backup.ts › upgradeData). */
import { effect } from '@preact/signals';
import { upgradeData, type BackupData, type Doc } from '@/domain/backup';
import type { BatchOp, CollectionName } from '@/data';
import { adventures, db, hasMasterData, isStaff, layouts, loaded, sessions } from '@/app/state';
import { layoutNeedsRounding, roundLayoutPages } from '@/domain/layouts';
import { toast } from '@/ui/feedback';

let finished = false;
let running = false;

let layoutsDone = false;
/** Layouts con posiciones o tamaños con decimales → px enteros (D63). Lo hace el primer admin o master que entra. */
export function startLayoutUpgrade(): () => void {
  return effect(() => {
    if (layoutsDone || !isStaff.value || !loaded.value.layouts) return;
    layoutsDone = true;
    const todo = layouts.value.filter(layoutNeedsRounding);
    if (!todo.length) return;
    db().batch(todo.map(l => ({ op: 'update' as const, col: 'layouts' as const, id: l.id, data: { pages: roundLayoutPages(l.pages) } })))
      .then(() => toast(`Layouts puestos al día: ${todo.length === 1 ? 'uno pasado' : `${todo.length} pasados`} a posiciones enteras`))
      .catch(e => { layoutsDone = false; console.error('No se han podido poner al día los layouts', e); });
  });
}

export function startMasterDataUpgrade(): () => void {
  return effect(() => {
    if (finished || running || !hasMasterData.value || !loaded.value.adventures || !loaded.value.sessions) return;
    running = true;
    upgrade()
      .then(n => {
        finished = true;
        if (n) toast(`Datos puestos al día: ${n} ${n === 1 ? 'nota pasada' : 'notas pasadas'} a datos privados de master`);
      })
      .catch(e => console.error('No se han podido poner al día los datos', e))
      .finally(() => { running = false; });
  });
}

const raw = (d: object) => d as unknown as Doc;

async function upgrade(): Promise<number> {
  const r = db().repos;
  const advs = adventures.value.filter(a => 'notes' in raw(a));
  const ses = sessions.value.filter(s => 'notes' in raw(s) || !('summary' in raw(s)));
  const pnotes = (await r.playerNotes.list()).filter(p => 'contact' in raw(p));
  if (!advs.length && !ses.length && !pnotes.length) return 0;

  const strip = (d: object) => { const { id: _i, ...rest } = raw(d); return rest; };
  const getAll = async (col: 'adventureNotes' | 'sessionNotes' | 'playerContacts', ids: string[]) => {
    const out: Record<string, Doc> = {};
    for (const id of ids) {
      const d = await r[col].get(id);
      if (d) out[id] = strip(d);
    }
    return out;
  };
  const before: BackupData = {
    adventures: Object.fromEntries(advs.map(a => [a.id, strip(a)])),
    adventureNotes: await getAll('adventureNotes', advs.map(a => a.id)),
    sessions: Object.fromEntries(ses.map(s => [s.id, strip(s)])),
    sessionNotes: await getAll('sessionNotes', ses.map(s => s.id)),
    playerNotes: Object.fromEntries(pnotes.map(p => [p.id, strip(p)])),
    playerContacts: await getAll('playerContacts', pnotes.map(p => p.id)),
  };
  const after = upgradeData(before);

  const ops: BatchOp[] = [];
  let moved = 0;
  /** Escribe los documentos privados nuevos o cambiados. */
  const setChanged = (col: CollectionName) => {
    for (const [id, d] of Object.entries(after[col] ?? {})) {
      if (JSON.stringify(d) === JSON.stringify(before[col]?.[id])) continue;
      const { createdAt: _c, updatedAt: _u, updatedBy: _b, ...data } = d;
      ops.push({ op: 'set', col, id, data });
      if (col !== 'playerContacts') moved++;
    }
  };
  setChanged('adventureNotes');
  setChanged('sessionNotes');
  setChanged('playerContacts');
  // y se quitan los campos antiguos (primero lo privado, en el mismo lote: todo o nada)
  for (const a of advs) ops.push({ op: 'update', col: 'adventures', id: a.id, data: { notes: undefined } });
  for (const s of ses) ops.push({ op: 'update', col: 'sessions', id: s.id, data: { notes: undefined, summary: after.sessions?.[s.id]?.summary ?? '' } });
  for (const p of pnotes) ops.push({ op: 'update', col: 'playerNotes', id: p.id, data: { contact: undefined } });
  for (let i = 0; i < ops.length; i += 400) await db().batch(ops.slice(i, i + 400));
  return moved;
}
