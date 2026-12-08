/* Prueba completa contra los emuladores de Firebase (Auth + Firestore con las reglas reales).
 *
 * Se lanza con `npm run e2e`, que arranca los emuladores y ejecuta este guion:
 *   1. carga datos de ejemplo en el emulador (sin pasar por las reglas);
 *   2. arranca la app en local conectada a los emuladores;
 *   3. ejecuta scripts/smoke.mjs entrando con Google (simulado) como admin y, al final, como jugadora.
 * Nada sale del PC ni toca los datos reales.
 */
import { spawn } from 'node:child_process';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const PROJECT = 'demo-gestor';
const PORT = 5198;

/* ---------- 1. datos de ejemplo (ficticios) ---------- */
const field = (key, label, kind, group, playerEditable = false) => ({ key, label, kind, group, playerEditable });
const fields = [
  field('nombre', 'Nombre', 'text', 'Identidad'),
  field('nivel', 'Nivel', 'number', 'Identidad'),
  field('fuerza', 'Fuerza', 'number', 'Características'),
  field('equipo', 'Equipo', 'longText', 'Textos', true),
];
const zone = (id, field, kind, x, y, w, h) => ({ id, field, kind, x, y, w, h, printable: true });
const seed = {
  // los admin empiezan pudiendo ver los datos de master (como en desarrollo); al final el admin se lo quita (D66).
  // El campo antiguo del usuario (masterDataAccess) lo quita la puesta al día cuando entra el master.
  'config/privacy': { adminMasterData: true },
  'users/admin@demo.local': { role: 'admin', active: true, masterDataAccess: true },
  'users/jugadora@demo.local': { role: 'player', active: true, playerId: 'demo-p1' },
  'users/master@example.com': { role: 'master', active: true },
  'games/demo-g1': {
    name: 'Juego de ejemplo', shortName: 'Ejemplo', description: '', color: '#c0392b', active: true, fields,
    playerEditableKeys: ['equipo'], defaultLayoutId: 'demo-l1',
  },
  'layouts/demo-l1': {
    gameId: 'demo-g1', name: 'Ficha de ejemplo', paper: 'A4',
    pages: [{
      id: 'p1', name: 'Anverso', width: 1000, height: 1414, hasImage: false,
      zones: [zone('z1', 'nombre', 'text', 60, 60, 600, 50), zone('z2', 'fuerza', 'text', 60.5, 140, 160.25, 60), zone('z3', 'equipo', 'longText', 60, 240, 880, 300)],
    }],
  },
  'characters/demo-c1': { gameId: 'demo-g1', playerId: 'demo-p1', name: 'Heroína', status: 'active', values: { nombre: 'Heroína', fuerza: '12' } },
  'characters/demo-c2': { gameId: 'demo-g1', playerId: 'demo-p2', name: 'Otro personaje', status: 'active', values: { nombre: 'Otro personaje' } },
  'characterNotes/demo-c1': { notes: 'Secreto del master' },
  'players/demo-p1': { name: 'Marta Ejemplo', active: true },
  'players/demo-p2': { name: 'Jordi Prueba', active: true },
  'players/demo-p3': { name: 'Laia Demo', active: true, isMaster: true },
  'players/demo-p4': { name: 'Pau Ficticio', active: false },
  // formato antiguo (D58): la app lo pone al día al entrar alguien con acceso a los datos de master
  'playerNotes/demo-p1': { contact: 'marta@example.com, 600 000 001', notes: '' },
  'groups/demo-k1': { name: 'Los del jueves', description: '', active: true, playerIds: ['demo-p1', 'demo-p2'] },
  'adventures/demo-a1': { gameId: 'demo-g1', name: 'Aventura de ejemplo', duration: '', origin: '', source: '', plannedHours: 40, description: '', notes: 'Nota antigua del master' },
  'campaigns/demo-cp1': {
    name: 'Partida de ejemplo', gameId: 'demo-g1', adventureId: 'demo-a1', groupId: 'demo-k1', masterId: 'demo-p3',
    members: [{ playerId: 'demo-p1', characterId: 'demo-c1' }, { playerId: 'demo-p2', characterId: 'demo-c2' }],
    memberIds: ['demo-p1', 'demo-p2'], status: 'active', description: '',
    frequencyDays: 7, defaultStartTime: '18:00',
  },
  'campaigns/demo-cp2': {
    name: 'Partida ajena', gameId: 'demo-g1', adventureId: 'demo-a1', groupId: '', masterId: 'demo-p3',
    members: [{ playerId: 'demo-p2' }], memberIds: ['demo-p2'], status: 'active', description: '',
    frequencyDays: 7, defaultStartTime: '18:00',
  },
  'sessions/demo-s1': {
    campaignId: 'demo-cp1', memberIds: ['demo-p1', 'demo-p2'], date: '2026-01-08', status: 'played', title: 'Primera sesión',
    actualStart: '18:10', actualEnd: '21:40', breakMinutes: 20,
    attendance: { 'demo-p1': { present: true, characterId: 'demo-c1' }, 'demo-p2': { present: false } }, notes: 'Nota antigua de la sesión',
    summary: 'Llegan al pueblo costero.', photos: ['demo-f1'],
    characterLog: { 'demo-c1': 'Encuentra la llave del faro.' },
  },
  'sessionImages/demo-f1': {
    sessionId: 'demo-s1', campaignId: 'demo-cp1', width: 40, height: 30,
    image: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#2c5f7c"/></svg>'),
  },
  // partida terminada a la que vino la jugadora: la puede valorar (D67)
  'campaigns/demo-cp3': {
    name: 'Partida terminada', gameId: 'demo-g1', adventureId: 'demo-a1', groupId: '', masterId: 'demo-p3',
    members: [{ playerId: 'demo-p1', characterId: 'demo-c1' }], memberIds: ['demo-p1'], attendedIds: ['demo-p1'], status: 'finished', description: '',
    frequencyDays: 7, defaultStartTime: '18:00',
  },
  'sessions/demo-s3': {
    campaignId: 'demo-cp3', memberIds: ['demo-p1'], date: '2025-11-06', status: 'played', title: 'Final',
    actualStart: '', actualEnd: '', realHours: 4, attendance: { 'demo-p1': { present: true, characterId: 'demo-c1' } }, summary: 'El final.',
  },
  'sessions/demo-s2': {
    campaignId: 'demo-cp2', memberIds: ['demo-p2'], date: '2026-01-15', status: 'played', title: '',
    actualStart: '', actualEnd: '', realHours: 3,
    attendance: { 'demo-p2': { present: true } }, summary: '',
  },
};

const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8181 } });
await env.clearFirestore();
await env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  for (const [path, data] of Object.entries(seed)) await setDoc(doc(db, path), data);
});
await env.cleanup();
console.log('Datos de ejemplo cargados en el emulador.');

/* ---------- 2. la app, conectada a los emuladores ---------- */
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'], {
  env: { ...process.env, VITE_FIREBASE_EMULATORS: '1', VITE_FIREBASE_PROJECT_ID: PROJECT },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let viteExit = null;
vite.on('exit', c => { viteExit = c; });
for (let i = 0; ; i++) {
  if (viteExit !== null) throw new Error(`Vite ha terminado (${viteExit})`);
  if (i > 120) { vite.kill(); throw new Error('Vite no arranca'); }
  try { if ((await fetch(`http://localhost:${PORT}/`)).ok) break; } catch { /* aún no */ }
  await new Promise(r => setTimeout(r, 500));
}

/* ---------- 3. la prueba de humo, entrando con Google simulado ---------- */
const code = await new Promise(resolve => {
  const p = spawn(process.execPath, ['scripts/smoke.mjs', `http://localhost:${PORT}`, '--login', '--player', '--master'], { stdio: 'inherit' });
  p.on('exit', resolve);
});
vite.kill();
process.exit(code ?? 1);
