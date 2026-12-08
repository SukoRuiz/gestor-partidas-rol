/* Pruebas de las reglas de Firestore contra el emulador local (npm run test:rules).
 * Datos ficticios: no usar correos ni nombres reales. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, increment, query, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

const PROJECT = 'demo-gestor';
let env: RulesTestEnvironment;

const ADMIN = 'admin@example.com';
const MASTER = 'master@example.com';
const PLAYER = 'jugadora@example.com';
const OTHER_PLAYER = 'otro@example.com';
const INACTIVE = 'inactivo@example.com';
const STRANGER = 'desconocido@example.com';

/** Cliente autenticado con Google (correo verificado). */
const as = (email: string, verified = true) =>
  env.authenticatedContext(email, { email, email_verified: verified }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8') },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const put = (path: string, data: object) => setDoc(doc(db, path), data);
    await put(`users/${ADMIN}`, { role: 'admin', active: true });
    await put(`users/${MASTER}`, { role: 'master', active: true, playerId: 'p-master' });
    await put(`users/${PLAYER}`, { role: 'player', active: true, playerId: 'p1' });
    await put(`users/${OTHER_PLAYER}`, { role: 'player', active: true, playerId: 'p2' });
    await put(`users/${INACTIVE}`, { role: 'master', active: false });

    await put('games/g1', { name: 'Juego de prueba', playerEditableKeys: ['notes', 'equipment'] });
    await put('players/p1', { name: 'Jugadora', active: true });
    await put('playerNotes/p1', { notes: 'privado' });
    await put('playerContacts/p1', { email: 'jugadora@example.com', phone: '' });
    await put('adventureNotes/a1', { notes: 'secreto', links: [{ url: 'https://example.com/', description: 'Preparación' }] });
    await put('sessionNotes/s1', { notes: 'secreto' });
    await put('sessionImages/f1', { sessionId: 's1', campaignId: 'k1', image: 'data:…', width: 10, height: 10 });
    await put('sessionImages/f2', { sessionId: 's2', campaignId: 'k2', image: 'data:…', width: 10, height: 10 });
    await put('characters/c1', { gameId: 'g1', playerId: 'p1', name: 'Heroína', values: { name: 'Heroína', notes: '', 'might.pool': '10' } });
    await put('characters/c2', { gameId: 'g1', playerId: 'p2', name: 'Otro', values: { name: 'Otro' } });
    await put('layouts/l1', { gameId: 'g1', name: 'Layout', paper: 'A4', pages: [] });
    await put('layoutImages/l1__p1', { image: 'data:…' });
    await put('portraits/c1', { image: 'data:…' });
    await put('portraits/c2', { image: 'data:…' });
    await put('characterNotes/c1', { notes: 'secreto' });
    await put('campaigns/k1', { name: 'Partida 1', memberIds: ['p1', 'p2'] });
    await put('campaigns/k2', { name: 'Partida 2', memberIds: ['p2'] });
    await put('sessions/s1', { campaignId: 'k1', memberIds: ['p1', 'p2'] });
    await put('sessions/s2', { campaignId: 'k2', memberIds: ['p2'] });
    await put('sagas/sg1', { gameId: 'g1', name: 'Campaña', hasArcs: false, arcs: [] });
  });
});

describe('sin acceso', () => {
  it('sin sesión no se lee nada', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'games/g1')));
  });
  it('una cuenta de Google que no está en users no lee nada', async () => {
    await assertFails(getDoc(doc(as(STRANGER), 'games/g1')));
    await assertFails(getDoc(doc(as(STRANGER), 'players/p1')));
  });
  it('un usuario inactivo no lee nada', async () => {
    await assertFails(getDoc(doc(as(INACTIVE), 'games/g1')));
  });
  it('con el correo sin verificar no se lee nada', async () => {
    await assertFails(getDoc(doc(as(ADMIN, false), 'games/g1')));
  });
  it('el correo no distingue mayúsculas', async () => {
    await assertSucceeds(getDoc(doc(as('Admin@Example.com'), 'games/g1')));
  });
  it('una colección no prevista está cerrada', async () => {
    await assertFails(setDoc(doc(as(ADMIN), 'otraCosa/x'), { a: 1 }));
  });
});

describe('usuarios', () => {
  it('cada uno lee su propio usuario', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), `users/${PLAYER}`)));
    await assertSucceeds(getDoc(doc(as(STRANGER), `users/${STRANGER}`))); // para saber que no tiene acceso
  });
  it('admin y master leen los demás; un jugador no', async () => {
    await assertFails(getDoc(doc(as(PLAYER), `users/${ADMIN}`)));
    await assertSucceeds(getDoc(doc(as(MASTER), `users/${PLAYER}`)));
    await assertSucceeds(getDocs(collection(as(MASTER), 'users')));
    await assertSucceeds(getDoc(doc(as(ADMIN), `users/${PLAYER}`)));
  });
  it('admin da de alta con un rol válido; un desconocido no', async () => {
    await assertSucceeds(setDoc(doc(as(ADMIN), 'users/nuevo@example.com'), { role: 'player', active: true, playerId: 'p9' }));
    await assertFails(setDoc(doc(as(ADMIN), 'users/raro@example.com'), { role: 'dios', active: true }));
    await assertFails(setDoc(doc(as(STRANGER), `users/${STRANGER}`), { role: 'admin', active: true }));
  });
  it('master da de alta masters y jugadores, nunca admins', async () => {
    await assertSucceeds(setDoc(doc(as(MASTER), 'users/nuevo2@example.com'), { role: 'player', active: true, playerId: 'p9' }));
    await assertSucceeds(setDoc(doc(as(MASTER), 'users/nuevo3@example.com'), { role: 'master', active: true }));
    await assertFails(setDoc(doc(as(MASTER), 'users/nuevo4@example.com'), { role: 'admin', active: true }));
    await assertFails(setDoc(doc(as(MASTER), 'users/nuevo5@example.com'), { role: 'player', active: true, masterDataAccess: true }));
  });
  it('master cambia, desactiva y da de baja a masters y jugadores, no a admins ni a sí mismo', async () => {
    const db = as(MASTER);
    await assertSucceeds(updateDoc(doc(db, `users/${PLAYER}`), { role: 'master' }));
    await assertSucceeds(updateDoc(doc(db, `users/${OTHER_PLAYER}`), { active: false }));
    await assertFails(updateDoc(doc(db, `users/${OTHER_PLAYER}`), { role: 'admin' }));
    await assertFails(updateDoc(doc(db, `users/${ADMIN}`), { active: false }));
    await assertFails(updateDoc(doc(db, `users/${ADMIN}`), { role: 'player' }));
    await assertFails(deleteDoc(doc(db, `users/${ADMIN}`)));
    await assertFails(updateDoc(doc(db, `users/${MASTER}`), { active: false }));
    await assertFails(deleteDoc(doc(db, `users/${MASTER}`)));
    await assertSucceeds(deleteDoc(doc(db, `users/${INACTIVE}`)));
  });
  it('un jugador no se sube el rol', async () => {
    await assertFails(updateDoc(doc(as(PLAYER), `users/${PLAYER}`), { role: 'admin' }));
  });
  it('admin no se borra ni se cambia el rol a sí mismo', async () => {
    await assertFails(deleteDoc(doc(as(ADMIN), `users/${ADMIN}`)));
    await assertFails(updateDoc(doc(as(ADMIN), `users/${ADMIN}`), { role: 'master' }));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), `users/${INACTIVE}`)));
  });
});

describe('datos privados de master (D58)', () => {
  const privateDocs = ['characterNotes/c1', 'playerNotes/p1', 'adventureNotes/a1', 'sessionNotes/s1'];
  it('el master los lee y escribe', async () => {
    const db = as(MASTER);
    for (const p of privateDocs) {
      await assertSucceeds(getDoc(doc(db, p)));
      await assertSucceeds(setDoc(doc(db, p), { notes: 'x' }));
    }
  });
  it('el admin sin acceso no los lee ni los escribe, pero puede borrarlos (al borrar una ficha, una aventura…)', async () => {
    const db = as(ADMIN);
    for (const p of privateDocs) {
      await assertFails(getDoc(doc(db, p)));
      await assertFails(setDoc(doc(db, p), { notes: 'x' }));
    }
    await assertSucceeds(deleteDoc(doc(db, 'adventureNotes/a1')));
  });
  it('el acceso del admin está en Ajustes: no se lo da él; el master lo da y lo quita; el admin lo puede quitar (D66)', async () => {
    await assertFails(setDoc(doc(as(ADMIN), 'config/privacy'), { adminMasterData: true }));
    await assertFails(setDoc(doc(as(PLAYER), 'config/privacy'), { adminMasterData: false }));
    // el campo antiguo del usuario ya no da acceso
    await assertSucceeds(updateDoc(doc(as(MASTER), `users/${ADMIN}`), { masterDataAccess: true }));
    await assertFails(getDoc(doc(as(ADMIN), 'characterNotes/c1')));
    await assertSucceeds(setDoc(doc(as(MASTER), 'config/privacy'), { adminMasterData: true }));
    await assertSucceeds(getDoc(doc(as(ADMIN), 'characterNotes/c1')));
    await assertSucceeds(setDoc(doc(as(ADMIN), 'adventureNotes/a1'), { notes: 'y', links: [] }));
    await assertSucceeds(setDoc(doc(as(MASTER), 'config/privacy'), { adminMasterData: false }));
    await assertFails(getDoc(doc(as(ADMIN), 'characterNotes/c1')));
    await assertSucceeds(setDoc(doc(as(MASTER), 'config/privacy'), { adminMasterData: true }));
    await assertSucceeds(setDoc(doc(as(ADMIN), 'config/privacy'), { adminMasterData: false }));
    await assertFails(deleteDoc(doc(as(ADMIN), 'config/privacy')));
    await assertSucceeds(getDoc(doc(as(PLAYER), 'config/privacy')));
  });
  it('un master solo toca el acceso de un admin, nada más de él', async () => {
    await assertFails(updateDoc(doc(as(MASTER), `users/${ADMIN}`), { masterDataAccess: true, active: false }));
    await assertFails(updateDoc(doc(as(MASTER), `users/${PLAYER}`), { masterDataAccess: true }));
  });
  it('un jugador no los ve', async () => {
    for (const p of privateDocs) await assertFails(getDoc(doc(as(PLAYER), p)));
  });
});

describe('fotos de las sesiones', () => {
  it('el jugador ve las fotos de sus sesiones, no las de otras, y no las sube', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'sessionImages/f1')));
    await assertFails(getDoc(doc(db, 'sessionImages/f2')));
    await assertFails(setDoc(doc(db, 'sessionImages/f3'), { sessionId: 's1', campaignId: 'k1', image: 'x', width: 1, height: 1 }));
  });
  it('admin y master las suben y borran', async () => {
    await assertSucceeds(setDoc(doc(as(MASTER), 'sessionImages/f3'), { sessionId: 's1', campaignId: 'k1', image: 'x', width: 1, height: 1 }));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'sessionImages/f3')));
  });
});

describe('contacto de los jugadores', () => {
  it('lo ven admin y master', async () => {
    await assertSucceeds(getDoc(doc(as(ADMIN), 'playerContacts/p1')));
    await assertSucceeds(setDoc(doc(as(MASTER), 'playerContacts/p2'), { email: 'otro@example.com', phone: '' }));
  });
  it('el jugador ve y cambia el suyo, solo correo y teléfono', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'playerContacts/p1')));
    await assertSucceeds(setDoc(doc(db, 'playerContacts/p1'), { email: 'nuevo@example.com', phone: '600 000 000', updatedBy: PLAYER }));
    await assertFails(setDoc(doc(db, 'playerContacts/p1'), { email: 'x@example.com', phone: '', notes: 'colado' }));
    await assertFails(deleteDoc(doc(db, 'playerContacts/p1')));
  });
  it('un jugador no ve el contacto de otro', async () => {
    await assertFails(getDoc(doc(as(OTHER_PLAYER), 'playerContacts/p1')));
    await assertFails(setDoc(doc(as(OTHER_PLAYER), 'playerContacts/p1'), { email: 'x@example.com', phone: '' }));
  });
});

describe('master', () => {
  it('lee y escribe todo lo de juego', async () => {
    const db = as(MASTER);
    await assertSucceeds(setDoc(doc(db, 'games/g2'), { name: 'Nuevo' }));
    await assertSucceeds(updateDoc(doc(db, 'characters/c1'), { 'values.might.pool': '12', playerId: 'p2' }));
    await assertSucceeds(getDoc(doc(db, 'characterNotes/c1')));
    await assertSucceeds(getDoc(doc(db, 'playerNotes/p1')));
    await assertSucceeds(setDoc(doc(db, 'campaigns/k3'), { name: 'Nueva', memberIds: [] }));
    await assertSucceeds(getDocs(collection(db, 'characters')));
    await assertSucceeds(setDoc(doc(db, 'layouts/l2'), { gameId: 'g1', name: 'Otro', paper: 'A3', pages: [] }));
    await assertSucceeds(setDoc(doc(db, 'layoutImages/l2__p1'), { image: 'data:…' }));
    await assertSucceeds(setDoc(doc(db, 'characterNotes/c2'), { notes: 'x' }));
  });
});

describe('jugador', () => {
  it('lee sus fichas y no las de otros', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'characters/c1')));
    await assertFails(getDoc(doc(db, 'characters/c2')));
  });
  it('puede listar sus fichas filtrando por su jugador, no todas', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDocs(query(collection(db, 'characters'), where('playerId', '==', 'p1'))));
    await assertFails(getDocs(collection(db, 'characters')));
  });
  it('modifica solo los campos editables por el jugador', async () => {
    const db = as(PLAYER);
    await assertSucceeds(updateDoc(doc(db, 'characters/c1'), { values: { name: 'Heroína', notes: 'nuevas notas', 'might.pool': '10' }, updatedBy: PLAYER }));
    await assertFails(updateDoc(doc(db, 'characters/c1'), { values: { name: 'Heroína', notes: '', 'might.pool': '99' } }));
    await assertFails(updateDoc(doc(db, 'characters/c1'), { values: { name: 'Otro nombre', notes: '', 'might.pool': '10' } }));
  });
  it('cambia un valor editable con una ruta, sin pisar los demás', async () => {
    const db = as(PLAYER);
    await assertSucceeds(updateDoc(doc(db, 'characters/c1'), { 'values.equipment': 'cuerda' }));
    await assertSucceeds(updateDoc(doc(db, 'characters/c1'), { 'values.equipment': deleteField() }));
    await assertFails(updateDoc(doc(db, 'characters/c1'), { 'values.might.pool': '99' }));
  });
  it('cambia la copia del nombre solo si el campo nombre es editable', async () => {
    const db = as(PLAYER);
    await assertFails(updateDoc(doc(db, 'characters/c1'), { name: 'Otra' }));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'games/g1'), { nameFieldKey: 'notes' }));
    await assertSucceeds(updateDoc(doc(db, 'characters/c1'), { name: 'Otra', 'values.notes': 'Otra' }));
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'games/g1'), { nameFieldKey: 'name' }));
    await assertFails(updateDoc(doc(db, 'characters/c1'), { name: 'Otra más' }));
  });
  it('lee los layouts y sus imágenes, pero no los escribe', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'layouts/l1')));
    await assertSucceeds(getDoc(doc(db, 'layoutImages/l1__p1')));
    await assertFails(setDoc(doc(db, 'layouts/l1'), { gameId: 'g1', name: 'x', pages: [] }));
    await assertFails(setDoc(doc(db, 'layoutImages/l1__p1'), { image: 'x' }));
  });
  it('no cambia el jugador, el juego ni el estado de su ficha', async () => {
    const db = as(PLAYER);
    await assertFails(updateDoc(doc(db, 'characters/c1'), { playerId: 'p2' }));
    await assertFails(updateDoc(doc(db, 'characters/c1'), { status: 'dead' }));
  });
  it('no modifica fichas ajenas, ni crea ni borra', async () => {
    const db = as(PLAYER);
    await assertFails(updateDoc(doc(db, 'characters/c2'), { values: { name: 'Otro', notes: 'x' } }));
    await assertFails(setDoc(doc(db, 'characters/c9'), { gameId: 'g1', playerId: 'p1', values: {} }));
    await assertFails(deleteDoc(doc(db, 'characters/c1')));
  });
  it('cambia el retrato de su ficha, no el de otras', async () => {
    const db = as(PLAYER);
    await assertSucceeds(setDoc(doc(db, 'portraits/c1'), { image: 'data:nuevo' }));
    await assertFails(setDoc(doc(db, 'portraits/c2'), { image: 'data:nuevo' }));
    await assertFails(getDoc(doc(db, 'portraits/c2')));
  });
  it('no ve las notas solo master ni los datos privados de jugadores', async () => {
    const db = as(PLAYER);
    await assertFails(getDoc(doc(db, 'characterNotes/c1')));
    await assertFails(getDoc(doc(db, 'playerNotes/p1')));
  });
  it('ve sus partidas y sesiones, no las demás, y no las edita', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'campaigns/k1')));
    await assertFails(getDoc(doc(db, 'campaigns/k2')));
    await assertSucceeds(getDocs(query(collection(db, 'campaigns'), where('memberIds', 'array-contains', 'p1'))));
    await assertFails(getDocs(collection(db, 'campaigns')));
    await assertSucceeds(getDoc(doc(db, 'sessions/s1')));
    await assertFails(getDoc(doc(db, 'sessions/s2')));
    await assertSucceeds(getDocs(query(collection(db, 'sessions'), where('memberIds', 'array-contains', 'p1'))));
    await assertFails(updateDoc(doc(db, 'campaigns/k1'), { name: 'Cambiada' }));
    await assertFails(updateDoc(doc(db, 'sessions/s1'), { summary: 'x' }));
  });
  it('lee los datos comunes pero no los escribe', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'games/g1')));
    await assertSucceeds(getDoc(doc(db, 'players/p1')));
    await assertFails(setDoc(doc(db, 'games/g1'), { name: 'x', playerEditableKeys: ['name', 'might.pool'] }));
    await assertFails(setDoc(doc(db, 'players/p1'), { name: 'x' }));
  });
  it('lee las campañas pero no las escribe', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'sagas/sg1')));
    await assertFails(setDoc(doc(as(PLAYER), 'sagas/sg1'), { name: 'x' }));
    await assertSucceeds(setDoc(doc(as(MASTER), 'sagas/sg1'), { name: 'x', hasArcs: false, arcs: [] }));
  });
});

describe('valoración de las partidas (D67)', () => {
  // k3: terminada, la jugadora (p1) vino; p2 estaba en la partida pero no vino. k1: activa.
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'campaigns/k3'), { name: 'Partida 3', status: 'finished', memberIds: ['p1', 'p2'], attendedIds: ['p1'] });
      await updateDoc(doc(db, 'campaigns/k1'), { status: 'active', attendedIds: ['p1'] });
    });
  });
  /** Votar como lo hace la web: la nota y, en el mismo lote, la suma y el número de notas sin leerlos. */
  const vote = (email: string, pid: string, cid: string, before: number, after: number, opts: { dismissed?: boolean; sum?: number; count?: number } = {}) => {
    const db = as(email);
    const b = writeBatch(db);
    b.set(doc(db, `ratings/${cid}__${pid}`), { campaignId: cid, playerId: pid, score: after, dismissed: opts.dismissed ?? false });
    const dSum = opts.sum ?? after - before;
    const dCount = opts.count ?? (after > 0 ? 1 : 0) - (before > 0 ? 1 : 0);
    if (dSum || dCount) b.set(doc(db, `ratingTotals/${cid}`), { sum: increment(dSum), count: increment(dCount) }, { merge: true });
    return b.commit();
  };

  it('la jugadora vota una partida terminada a la que vino, y cambia su nota', async () => {
    await assertSucceeds(vote(PLAYER, 'p1', 'k3', 0, 8));
    await assertSucceeds(getDoc(doc(as(PLAYER), 'ratings/k3__p1')));
    await assertSucceeds(vote(PLAYER, 'p1', 'k3', 8, 6));
    await assertSucceeds(vote(PLAYER, 'p1', 'k3', 6, 0, { dismissed: true }));
    const t = await getDoc(doc(as(MASTER), 'ratingTotals/k3'));
    if (t.data()?.sum !== 0 || t.data()?.count !== 0) throw new Error(`Suma mal: ${JSON.stringify(t.data())}`);
  });
  it('no vota sin haber venido, con la partida sin terminar, por otro ni con una nota fuera de 1–10', async () => {
    await assertFails(vote(OTHER_PLAYER, 'p2', 'k3', 0, 8));
    await assertFails(vote(PLAYER, 'p1', 'k1', 0, 8));
    await assertFails(vote(PLAYER, 'p2', 'k3', 0, 8));
    await assertFails(vote(PLAYER, 'p1', 'k3', 0, 11));
  });
  it('la suma tiene que cuadrar con su voto', async () => {
    await assertFails(vote(PLAYER, 'p1', 'k3', 0, 8, { sum: 80 }));
    await assertFails(vote(PLAYER, 'p1', 'k3', 0, 8, { count: 3 }));
    await assertFails(vote(PLAYER, 'p1', 'k3', 0, 8, { sum: 0, count: 0 })); // la nota sin la suma
    const db = as(PLAYER);
    await assertFails(setDoc(doc(db, 'ratingTotals/k3'), { sum: increment(5), count: increment(1) }, { merge: true })); // la suma sin la nota
  });
  it('las notas son anónimas: el master ve la suma, no la nota de cada uno; otros jugadores, nada', async () => {
    await assertSucceeds(vote(PLAYER, 'p1', 'k3', 0, 8));
    await assertFails(getDoc(doc(as(MASTER), 'ratings/k3__p1')));
    await assertFails(getDocs(collection(as(MASTER), 'ratings')));
    await assertSucceeds(getDoc(doc(as(MASTER), 'ratingTotals/k3')));
    await assertFails(getDoc(doc(as(ADMIN), 'ratingTotals/k3')));
    await assertFails(getDoc(doc(as(PLAYER), 'ratingTotals/k3')));
    await assertFails(getDoc(doc(as(OTHER_PLAYER), 'ratings/k3__p1')));
    await assertSucceeds(getDocs(query(collection(as(PLAYER), 'ratings'), where('playerId', '==', 'p1'))));
    await assertSucceeds(deleteDoc(doc(as(MASTER), 'ratings/k3__p1'))); // al borrar la partida
  });
  it('comentarios: los escribe quien vino (quedan sin leer); los leen ella y el master, que los marca como leídos', async () => {
    const db = as(PLAYER);
    const c = { campaignId: 'k3', playerId: 'p1', comment: 'Muy buena', read: false };
    await assertSucceeds(setDoc(doc(db, 'ratingComments/k3__p1'), c));
    await assertFails(setDoc(doc(db, 'ratingComments/k3__p1'), { ...c, read: true }));
    await assertFails(setDoc(doc(as(OTHER_PLAYER), 'ratingComments/k3__p2'), { ...c, playerId: 'p2' }));
    await assertFails(setDoc(doc(db, 'ratingComments/k1__p1'), { ...c, campaignId: 'k1' }));
    await assertFails(getDoc(doc(as(OTHER_PLAYER), 'ratingComments/k3__p1')));
    await assertFails(getDoc(doc(as(ADMIN), 'ratingComments/k3__p1')));
    await assertSucceeds(getDoc(doc(as(MASTER), 'ratingComments/k3__p1')));
    await assertSucceeds(updateDoc(doc(as(MASTER), 'ratingComments/k3__p1'), { read: true }));
    await assertSucceeds(getDocs(query(collection(db, 'ratingComments'), where('playerId', '==', 'p1'))));
  });
});
