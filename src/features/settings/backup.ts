/* Copia de seguridad: descargar todo e importar una copia (también la de la migración, docs/07-migracion.md).
 * Se hace con la sesión del admin o de un master: las reglas de la base de datos lo permiten. Los datos
 * privados de master solo entran si quien la hace los puede ver (D58); si no, se dejan como están. */
import {
  IMAGE_COLLECTIONS, KEEP_ALWAYS, backupFileName, cleanupTargets, makeBackup, matchPlayers, missingOptions, remapPlayers, withoutId,
  type Backup, type BackupData, type Doc,
} from '@/domain/backup';
import { DEFAULT_LISTS } from '@/domain/lists';
import type { ListsConfig } from '@/domain/types';
import { COLLECTIONS, MASTER_COLLECTIONS, type BatchOp, type CollectionName } from '@/data/types';
import { db, hasMasterData, lists, players, role } from '@/app/state';
import { PAGE_IMAGE, PORTRAIT_IMAGE, SESSION_PHOTO, compressImage, type CompressOptions } from '@/lib/images';
import { download } from '@/lib/files';

/** Colecciones que puede leer y escribir quien hace la copia (sin los datos de master si no los ve). */
export const reachable = (): CollectionName[] => COLLECTIONS.filter(c => hasMasterData.value || !MASTER_COLLECTIONS.includes(c));

/** Lee todas las colecciones (o las indicadas). */
export async function readAll(cols: CollectionName[] = reachable()): Promise<BackupData> {
  const out: BackupData = {};
  for (const c of cols) {
    const docs = await db().repos[c].list();
    out[c] = Object.fromEntries(docs.map(d => [d.id, withoutId(d as unknown as Doc)]));
  }
  return out;
}

export async function downloadBackup() {
  const b = makeBackup(await readAll());
  download(new Blob([JSON.stringify(b)], { type: 'application/json' }), backupFileName());
}

/** Reduce una imagen si no es JPEG o pesa más de lo que cabe (las plantillas antiguas venían en PNG de varios MB). */
async function shrink(dataUrl: unknown, o: CompressOptions): Promise<unknown> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
  if (dataUrl.startsWith('data:image/jpeg') && dataUrl.length <= o.maxBytes) return dataUrl;
  const blob = await (await fetch(dataUrl)).blob();
  return (await compressImage(blob, o)).dataUrl;
}

export interface ImportOptions {
  /** Vaciar antes (todo menos usuarios, listas y los jugadores conservados). */
  clean: boolean;
  /** Jugadores que se conservan al vaciar. */
  keep: string[];
}

export interface ImportResult {
  deleted: number;
  written: Record<string, number>;
  /** Jugadores de la copia unidos con uno que ya había: [nombre en la copia, nombre que se queda]. */
  merged: [string, string][];
  /** Usuarios de la copia que ya existían o que no se pueden dar de alta (un master no da de alta admins). */
  usersSkipped: number;
  /** Datos privados de master de la copia que no se han importado (quien importa no los ve). */
  privateSkipped: number;
}

/** Jugadores que quedarán (los conservados si se vacía; todos si no) y con quién se une cada uno de la copia. */
export function previewMerge(b: Backup, o: ImportOptions): [string, string][] {
  const remaining = o.clean ? players.value.filter(p => o.keep.includes(p.id)) : players.value;
  const map = matchPlayers(b.data.players ?? {}, remaining);
  return [...map].map(([from, to]) => [String(b.data.players?.[from]?.name ?? from), remaining.find(p => p.id === to)?.name ?? to]);
}

export async function importBackup(b: Backup, o: ImportOptions, progress: (text: string) => void): Promise<ImportResult> {
  const r = db().repos;
  const result: ImportResult = { deleted: 0, written: {}, merged: previewMerge(b, o), usersSkipped: 0, privateSkipped: 0 };
  const cols = reachable();

  // 1. vaciar
  if (o.clean) {
    progress('Leyendo lo que hay…');
    const current: Record<string, string[]> = {};
    for (const c of cols) {
      if (KEEP_ALWAYS.includes(c)) continue;
      current[c] = (await r[c].list()).map(d => d.id);
    }
    const targets = cleanupTargets(current, o.keep);
    for (let i = 0; i < targets.length; i += 400) {
      progress(`Borrando… ${i} de ${targets.length}`);
      await db().batch(targets.slice(i, i + 400).map(t => ({ op: 'delete', col: t.col as CollectionName, id: t.id })));
    }
    result.deleted = targets.length;
  }

  // 2. unir jugadores con los que quedan
  const remaining = o.clean ? players.value.filter(p => o.keep.includes(p.id)) : players.value;
  const map = matchPlayers(b.data.players ?? {}, remaining);
  const data = remapPlayers(b.data, map);
  const mergedIds = new Set(map.values());

  const ops: BatchOp[] = [];
  const heavy: BatchOp[] = [];
  const count = (c: string) => { result.written[c] = (result.written[c] ?? 0) + 1; };

  for (const col of COLLECTIONS) {
    let docs = data[col];
    if (!docs) continue;
    if (!cols.includes(col)) { result.privateSkipped += Object.keys(docs).length; continue; }
    if (col === 'users') {
      // el acceso de un admin a los datos de master lo da un master en la web, nunca una copia
      docs = Object.fromEntries(Object.entries(docs).map(([id, { masterDataAccess: _m, ...u }]) => [id, u]));
    }
    for (const [id, d] of Object.entries(docs)) {
      if (col === 'users') {
        // los usuarios no se sustituyen nunca (podría quitarle el acceso a alguien): solo se añaden los que faltan
        if (await r.users.get(id) || (role.value !== 'admin' && d.role === 'admin')) { result.usersSkipped++; continue; }
      } else if (col === 'players' && mergedIds.has(id)) {
        // el jugador ya existe: se queda como está (solo se marca como master si en la copia lo era)
        if (d.isMaster === true) ops.push({ op: 'update', col: 'players', id, data: { isMaster: true } });
        continue;
      } else if ((col === 'playerNotes' || col === 'playerContacts') && mergedIds.has(id) && (await r[col].get(id))) {
        continue;
      }
      const op: BatchOp = { op: 'set', col, id, data: d };
      (IMAGE_COLLECTIONS.includes(col) ? heavy : ops).push(op);
      count(col);
    }
  }

  // 3. listas: las de la copia (si trae) y las opciones que usen sus aventuras
  const base: ListsConfig = { ...DEFAULT_LISTS, ...lists.value, ...(data.config?.lists as Partial<ListsConfig> | undefined) };
  const extra = missingOptions(base, data.adventures);
  if (extra) ops.push({ op: 'set', col: 'config', id: 'lists', data: { adventureDurations: extra.adventureDurations, adventureOrigins: extra.adventureOrigins } });

  // 4. escribir: primero lo ligero, en lotes; después las imágenes, de una en una y comprimidas
  for (let i = 0; i < ops.length; i += 400) {
    progress(`Guardando datos… ${i} de ${ops.length}`);
    await db().batch(ops.slice(i, i + 400));
  }
  let n = 0;
  for (const op of heavy) {
    progress(`Guardando imágenes… ${++n} de ${heavy.length}`);
    if (op.op !== 'set') continue;
    const d = op.data as Doc;
    const image = await shrink(d.image, op.col === 'portraits' ? PORTRAIT_IMAGE : op.col === 'sessionImages' ? SESSION_PHOTO : PAGE_IMAGE);
    await db().batch([{ ...op, data: { ...d, image } }]);
  }
  return result;
}
