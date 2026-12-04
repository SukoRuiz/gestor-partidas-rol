/* Migración: convierte la copia de seguridad de la web anterior al formato de copia de esta app
 * (docs/07-migracion.md). La copia resultante se importa en Ajustes › Copia de seguridad.
 *
 *   node scripts/migration/convertir.mjs [copia.json]   (por defecto, el .json más reciente de entrada/)
 *   node scripts/migration/convertir.mjs --ensayo        (sin copia: solo el juego y los layouts)
 *
 * Lee:
 *   - entrada/configuracion.json: datos de la migración (ignorado por git: tiene datos personales).
 *   - la copia de la web anterior (en entrada/).
 *   - del proyecto anterior (`proyectoAnterior`): el catálogo de campos, los layouts incluidos y sus imágenes.
 * Escribe salida/copia-migracion-AAAA-MM-DD.json (también ignorada por git).
 *
 * Nada de un juego concreto en este código: el nombre del juego sale de la configuración
 * (`juego`) o, si no está, del manifiesto del proyecto anterior.
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const entrada = join(here, 'entrada');
const salida = join(here, 'salida');

const args = process.argv.slice(2);
const ensayo = args.includes('--ensayo');
const cfg = JSON.parse(await readFile(join(entrada, 'configuracion.json'), 'utf8'));
const old = resolve(root, cfg.proyectoAnterior);

/* ---------- utilidades ---------- */
const norm = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
/** Las claves no llevan puntos (el punto separa rutas al guardar): might.pool → might-pool */
const key = f => String(f).replaceAll('.', '-');
const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const num = v => {
  if (v === '' || v == null) return undefined;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
async function fileAsDataUrl(rel) {
  const p = join(old, rel.split('?')[0]);
  const mime = MIME[extname(p).toLowerCase()];
  if (!mime) throw new Error(`Imagen de tipo desconocido: ${rel}`);
  return `data:${mime};base64,${(await readFile(p)).toString('base64')}`;
}
const toMin = t => (/^\d{1,2}:\d{2}$/.test(t ?? '') ? +t.slice(0, 2) * 60 + +t.slice(3) : null);
/** Fecha de creación de la web anterior (se conserva). */
const created = o => (typeof o?.created_at === 'string' && o.created_at ? { createdAt: o.created_at } : {});

/* ---------- origen ---------- */
async function findBackup() {
  const explicit = args.find(a => !a.startsWith('--'));
  if (explicit) return resolve(explicit);
  const files = (await readdir(entrada)).filter(f => f.endsWith('.json') && f !== 'configuracion.json');
  if (!files.length) return null;
  const withTime = await Promise.all(files.map(async f => ({ f, t: (await stat(join(entrada, f))).mtimeMs })));
  return join(entrada, withTime.sort((a, b) => b.t - a.t)[0].f);
}
const backupPath = ensayo ? null : await findBackup();
if (!ensayo && !backupPath) {
  console.error('No hay copia de la web anterior en scripts/migration/entrada/ (o usa --ensayo).');
  process.exit(1);
}
const src = backupPath ? JSON.parse(await readFile(backupPath, 'utf8')) : {};
if (backupPath && !Array.isArray(src.characters)) {
  console.error('El archivo no parece una copia de la web anterior (falta "characters").');
  process.exit(1);
}

const { CATALOG, TABLES } = await import(pathToFileURL(join(old, 'layouts/fields.js')).href);
const { BUILTIN, PAPERS } = await import(pathToFileURL(join(old, 'layouts/index.js')).href);

/* ---------- juego y campos ---------- */
let manifest = {};
try { manifest = JSON.parse(await readFile(join(old, 'manifest.webmanifest'), 'utf8')); } catch { /* sin manifiesto */ }
const g = cfg.juego ?? {};
const gameName = g.nombre || String(manifest.name ?? '').split('·').pop().trim() || 'Juego';
const gameId = slug(g.nombreCorto || gameName);

const KIND = { text: 'text', md: 'longText', cb: 'check', dot: 'dot', steps: 'steps', portrait: 'portrait', table: 'table' };
const COL_KIND = { text: 'text', dot: 'dot', cb: 'check' };

/** Ruta antigua de cada clave nueva (para leer los datos de las fichas). */
const oldPath = new Map();
const fields = CATALOG.flatMap(group => group.items.map(it => {
  const f = { key: key(it.f), label: it.label, group: group.group, kind: KIND[it.kinds[0]] ?? 'text', playerEditable: false };
  oldPath.set(f.key, it.f);
  const defaults = {};
  if (it.def?.fs) defaults.fontSize = it.def.fs;
  if (it.def?.cls === 'center') defaults.align = 'center';
  if (Object.keys(defaults).length) f.defaults = defaults;
  if (f.kind === 'table') {
    const t = TABLES[it.f];
    f.table = { rows: t.rows, columns: t.cols.map(c => ({ key: c.c, label: c.label, kind: COL_KIND[c.k] ?? 'text', width: c.w })) };
  }
  return f;
}));
const fieldByKey = new Map(fields.map(f => [f.key, f]));

/* ---------- layouts ---------- */
const layouts = {};
const layoutImages = {};
function zone(z, i) {
  const out = { id: `z${i + 1}`, field: z.f ? key(z.f) : '', kind: KIND[z.k] ?? 'text', x: z.x, y: z.y, w: z.w, h: z.h, printable: true };
  if (z.fs) out.fontSize = z.fs;
  if (z.cls === 'center') out.align = 'center';
  if (z.k === 'table') {
    const def = TABLES[z.f];
    if (z.rows) out.rows = z.rows;
    out.columns = (Array.isArray(z.cols) && z.cols.length ? z.cols : def?.cols ?? []).map(c => ({ key: c.c, width: c.w }));
  }
  return out;
}
async function addLayout(id, d, images) {
  const pages = [];
  for (const [i, p] of (d.pages ?? []).entries()) {
    let image = '';
    if (p.image && images?.[p.id]) image = images[p.id];
    else if (p.background) image = await fileAsDataUrl(p.background);
    if (image) layoutImages[`${id}__${p.id}`] = { image };
    pages.push({ id: p.id, name: p.name || `Página ${i + 1}`, width: p.width, height: p.height, hasImage: !!image, zones: (p.fields ?? []).map(zone) });
  }
  layouts[id] = { gameId, name: d.name || 'Sin nombre', paper: PAPERS[d.size] ? d.size : 'A4', pages };
}
const storedLayouts = src.layouts ?? [];
for (const b of BUILTIN) {
  // una versión modificada en la web sustituye a la incluida si es de su misma versión (o más nueva)
  const d = storedLayouts.find(x => x.id === b.id && (x.baseVersion || 0) >= (b.version || 0));
  await addLayout(b.id, d ? { ...d, name: d.name || b.name, size: d.size || b.size } : b, d?.images);
}
for (const d of storedLayouts) if (!BUILTIN.some(b => b.id === d.id)) await addLayout(d.id, d, d.images);

const game = {
  name: gameName,
  shortName: g.nombreCorto || String(manifest.short_name ?? '') || gameName,
  description: g.descripcion || '',
  color: g.color || '#c0392b',
  active: true,
  fields,
  playerEditableKeys: [],
  defaultLayoutId: BUILTIN[0]?.id,
  nameFieldKey: fieldByKey.has('name') ? 'name' : undefined,
};

/* ---------- jugadores y grupo ---------- */
const players = {};
const playerNotes = {};
for (const p of src.players ?? []) {
  players[p.id] = { name: String(p.name ?? '').trim() || 'Sin nombre', active: p.active !== false, ...created(p) };
  if (p.contact || p.notes) playerNotes[p.id] = { contact: p.contact || '', notes: p.notes || '' };
}
const playerByName = new Map(Object.entries(players).map(([id, p]) => [norm(p.name), id]));
let masterId = '';
if (cfg.masterPartidasExistentes) {
  masterId = playerByName.get(norm(cfg.masterPartidasExistentes)) ?? '';
  if (!masterId) {
    masterId = slug(cfg.masterPartidasExistentes);
    players[masterId] = { name: cfg.masterPartidasExistentes, active: true };
    playerByName.set(norm(cfg.masterPartidasExistentes), masterId);
  }
  players[masterId].isMaster = true;
}
const groupId = slug(cfg.grupoInicial || 'grupo');
const groups = {
  [groupId]: { name: cfg.grupoInicial || 'Grupo', description: '', active: true, playerIds: Object.keys(players) },
};

/* ---------- fichas y retratos ---------- */
const characters = {};
const portraits = {};
for (const c of src.characters ?? []) {
  const d = c.data ?? {};
  const values = {};
  for (const f of fields) {
    if (f.kind === 'portrait') continue;
    const v = get(d, oldPath.get(f.key));
    if (f.kind === 'table') {
      const rows = (Array.isArray(v) ? v : []).map(r => Object.fromEntries(
        Object.entries(r ?? {}).filter(([, x]) => x !== '' && x !== false && x != null).map(([k, x]) => [k, typeof x === 'boolean' ? x : String(x)])));
      while (rows.length && !Object.keys(rows.at(-1)).length) rows.pop();
      if (rows.length) values[f.key] = rows;
    } else if (typeof v === 'boolean') {
      if (v) values[f.key] = true;
    } else if (v != null && String(v) !== '') values[f.key] = String(v);
  }
  const playerId = (d.playerId && players[d.playerId] ? d.playerId : playerByName.get(norm(d.player))) || '';
  characters[c.id] = { gameId, name: String(d.name ?? '').trim(), status: 'active', values, ...(playerId ? { playerId } : {}) };
  if (c.portrait) {
    portraits[c.id] = {
      image: c.portrait, fit: d.portraitFit === 'contain' ? 'contain' : 'cover',
      x: num(d.portraitPos?.x) ?? 50, y: num(d.portraitPos?.y) ?? 50,
    };
  }
}

/* ---------- aventuras, partidas y sesiones ---------- */
const CAMPAIGN_STATUS = { activa: 'active', 'en pausa': 'paused', terminada: 'finished' };
const SESSION_STATUS = { jugada: 'played', planificada: 'planned', cancelada: 'cancelled' };
const adventures = {};
const campaigns = {};
for (const c of src.campaigns ?? []) {
  const adventureId = `${c.id}-aventura`;
  const hours = num(c.targetHours);
  adventures[adventureId] = { ...created(c),
    gameId, name: c.name || 'Sin nombre', duration: 'campana', origin: 'publicada', source: '', description: '', notes: '',
    ...(hours ? { plannedHours: hours } : {}),
  };
  const members = (c.members ?? []).filter(m => m.playerId && players[m.playerId]).map(m => ({
    playerId: m.playerId, ...(m.characterId && characters[m.characterId] ? { characterId: m.characterId } : {}),
  }));
  campaigns[c.id] = { ...created(c),
    name: c.name || 'Sin nombre', gameId, adventureId, groupId, masterId, members, memberIds: [...new Set(members.map(m => m.playerId))],
    status: CAMPAIGN_STATUS[c.status] ?? 'active', description: c.description || '',
    startDate: c.startDate || '', endDate: c.endDate || '', frequencyDays: num(c.frequency) ?? 0, defaultStartTime: c.defaultStart || '',
    ...(c.layoutId && layouts[c.layoutId] && c.layoutId !== game.defaultLayoutId ? { layoutId: c.layoutId } : {}),
  };
}
const sessions = {};
for (const s of src.sessions ?? []) {
  const camp = campaigns[s.campaignId];
  if (!camp) { console.warn(`Sesión ${s.id} sin partida: no se migra.`); continue; }
  const attendance = Object.fromEntries(Object.entries(s.attendance ?? {}).filter(([pid]) => players[pid]).map(([pid, a]) => [pid, {
    present: a?.present !== false, ...(a?.characterId && characters[a.characterId] ? { characterId: a.characterId } : {}),
  }]));
  const breakMinutes = num(s.breakMin);
  const realHours = num(s.realHours);
  sessions[s.id] = { ...created(s),
    campaignId: s.campaignId, memberIds: [...new Set([...camp.memberIds, ...Object.keys(attendance)])],
    date: s.date || '', status: SESSION_STATUS[s.status] ?? 'played', title: s.title || '',
    actualStart: s.actualStart || '', actualEnd: s.actualEnd || '', attendance, notes: s.notes || '',
    ...(breakMinutes != null ? { breakMinutes } : {}), ...(realHours != null ? { realHours } : {}),
  };
}

// el master que no juega (sin fichas ni sitio como jugador en ninguna partida) no va en el grupo
if (masterId && !Object.values(characters).some(c => c.playerId === masterId) && !Object.values(campaigns).some(c => c.memberIds.includes(masterId))) {
  groups[groupId].playerIds = groups[groupId].playerIds.filter(id => id !== masterId);
}

/* ---------- salida ---------- */
const data = {
  games: { [gameId]: JSON.parse(JSON.stringify(game)) }, layouts, layoutImages, players, playerNotes, groups,
  characters, portraits, adventures, campaigns, sessions,
};
const now = new Date();
const out = { app: 'gestor-partidas-rol', version: 1, createdAt: now.toISOString(), source: ensayo ? 'ensayo de migración' : 'migración', data };
await mkdir(salida, { recursive: true });
const file = join(salida, `copia-migracion-${now.toISOString().slice(0, 10)}.json`);
await writeFile(file, JSON.stringify(out));

/* ---------- resumen para comprobar con la web anterior ---------- */
const realMin = s => {
  if (s.realHours != null) return Math.round(s.realHours * 60);
  const a = toMin(s.actualStart), b = toMin(s.actualEnd);
  if (a == null || b == null) return null;
  return Math.max(0, (b >= a ? b - a : b + 1440 - a) - (s.breakMinutes ?? 0));
};
console.log(`Origen: ${backupPath ?? '(ensayo, sin copia)'}`);
console.log(`Juego: ${game.name} (${fields.length} campos)`);
for (const [k, v] of Object.entries(data)) console.log(`  ${k.padEnd(14)} ${Object.keys(v).length}`);
for (const [id, c] of Object.entries(campaigns)) {
  const ss = Object.values(sessions).filter(s => s.campaignId === id && s.status === 'played');
  const min = ss.reduce((a, s) => a + (realMin(s) ?? 0), 0);
  console.log(`  · ${c.name}: ${ss.length} sesiones jugadas, ${(min / 60).toFixed(1).replace('.', ',')} h`);
}
console.log(`Escrito: ${file} (${(JSON.stringify(out).length / 1e6).toFixed(1)} MB)`);
