/* Puesta al día de los datos que ya hay en la base de datos al formato con datos privados de master (D58):
 * notas de aventuras y sesiones → colecciones solo para masters, y contacto de texto libre → correo y teléfono.
 * Se hace sola, una vez, en cuanto entra alguien que puede ver los datos de master. Usa la misma
 * conversión que las copias de seguridad antiguas (domain/backup.ts › upgradeData). */
import { effect } from '@preact/signals';
import { upgradeData, type BackupData, type Doc } from '@/domain/backup';
import type { BatchOp, CollectionName } from '@/data';
import { adminMasterData, adventures, campaigns, db, hasMasterData, isStaff, layouts, loaded, role, sessions, sessionsOf, users } from '@/app/state';
import { attendedIdsOf, fillSessionCharacters, membersWithSessionCharacters, missingMembers } from '@/domain/campaigns';
import { saveMembers, withNames } from '@/features/campaigns/ops';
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

/* ---------- fase 11 (D64, D66, D68) ---------- */

let fase11Done = false;
/**
 * Lo hace el primer admin o master que entra:
 *  - aventuras sin duración ni origen (D64) y fuera la lista de opciones de Ajustes;
 *  - partidas con todos los que han jugado alguna sesión como jugadores, y con `attendedIds` al día (D68).
 */
export function startFase11Upgrade(): () => void {
  return effect(() => {
    if (fase11Done || !isStaff.value || !['adventures', 'campaigns', 'sessions'].every(k => loaded.value[k])) return;
    fase11Done = true;
    upgradeFase11()
      .then(n => { if (n) toast(`Datos puestos al día: ${n === 1 ? 'una partida o aventura' : `${n} partidas y aventuras`} (jugadores de sesión, campañas)`); })
      .catch(e => { fase11Done = false; console.error('No se han podido poner al día los datos (fase 11)', e); });
  });
}

async function upgradeFase11(): Promise<number> {
  const ops: BatchOp[] = [];
  let n = 0;
  for (const a of adventures.value) {
    const d = raw(a);
    if (!('duration' in d) && !('origin' in d)) continue;
    ops.push({ op: 'update', col: 'adventures', id: a.id, data: { duration: undefined, origin: undefined } as never });
    n++;
  }
  if (ops.length) await db().batch(ops);
  if ((await db().repos.config.get('lists'))) await db().batch([{ op: 'delete', col: 'config', id: 'lists' }]);
  for (const c of campaigns.value) {
    const ss = sessionsOf(c.id);
    const missing = missingMembers(c, ss);
    const attended = attendedIdsOf(ss);
    if (missing.length) await saveMembers(c, [...c.members, ...missing]);
    if (missing.length || attended.join() !== (c.attendedIds ?? []).join()) {
      await db().repos.campaigns.update(c.id, { attendedIds: attended });
      n++;
    }
  }
  return n;
}

let privacyDone = false;
/**
 * El acceso de los admin a los datos de master pasa de cada usuario a Ajustes (D66): si algún admin lo
 * tenía, se activa para todos los admin y se quita el campo antiguo. Solo lo puede hacer un master.
 */
export function startPrivacyUpgrade(): () => void {
  return effect(() => {
    if (privacyDone || role.value !== 'master' || !loaded.value.users || !loaded.value.privacy) return;
    const old = users.value.filter(u => 'masterDataAccess' in raw(u));
    privacyDone = true;
    if (!old.length) return;
    const on = old.some(u => u.masterDataAccess === true);
    db().batch([
      ...(on && !adminMasterData.value ? [{ op: 'set' as const, col: 'config' as const, id: 'privacy', data: { adminMasterData: true } }] : []),
      ...old.map(u => ({ op: 'update' as const, col: 'users' as const, id: u.id, data: { masterDataAccess: undefined } })),
    ])
      .then(() => { if (on) toast('El permiso de los admin para ver los datos de master está ahora en Ajustes'); })
      .catch(e => { privacyDone = false; console.error('No se ha podido pasar el permiso de los admin a Ajustes', e); });
  });
}

/* ---------- partidas sin calendario y ficha fija por partida (D72, D75) ---------- */

let partidasDone = false;
/**
 * Lo hace el primer admin o master que entra:
 *  - quita la periodicidad y la hora habitual de las partidas (D75);
 *  - a quien no tiene ficha en la partida le pone la de su sesión más reciente, y en las sesiones pone la
 *    ficha de la partida a quien no tenía ninguna (D72). Las fichas distintas ya apuntadas no se tocan.
 */
export function startPartidasUpgrade(): () => void {
  return effect(() => {
    if (partidasDone || !isStaff.value || !['campaigns', 'sessions', 'characters'].every(k => loaded.value[k])) return;
    partidasDone = true;
    upgradePartidas()
      .then(n => { if (n) toast(`Datos puestos al día: ${n === 1 ? 'una partida' : `${n} partidas`} (sin calendario, fichas en las sesiones)`); })
      .catch(e => { partidasDone = false; console.error('No se han podido poner al día las partidas', e); });
  });
}

async function upgradePartidas(): Promise<number> {
  let n = 0;
  for (const c of campaigns.value) {
    const ops: BatchOp[] = [];
    const d = raw(c);
    if ('frequencyDays' in d || 'defaultStartTime' in d) {
      ops.push({ op: 'update', col: 'campaigns', id: c.id, data: { frequencyDays: undefined, defaultStartTime: undefined } as never });
    }
    const ss = sessionsOf(c.id);
    const fixed = membersWithSessionCharacters(c, ss);
    const members = fixed ?? c.members;
    if (fixed) ops.push({ op: 'update', col: 'campaigns', id: c.id, data: { members: withNames(fixed) } });
    for (const s of ss) {
      const attendance = fillSessionCharacters(members, s);
      if (attendance) ops.push({ op: 'update', col: 'sessions', id: s.id, data: { attendance } });
    }
    if (!ops.length) continue;
    await db().batch(ops);
    n++;
  }
  return n;
}
