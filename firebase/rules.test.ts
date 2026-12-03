/* Pruebas de las reglas de Firestore contra el emulador local (npm run test:rules).
 * Datos ficticios: no usar correos ni nombres reales. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where,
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
    await put('playerNotes/p1', { contact: 'privado', notes: 'privado' });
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
  it('nadie salvo admin lee los demás', async () => {
    await assertFails(getDoc(doc(as(PLAYER), `users/${ADMIN}`)));
    await assertFails(getDoc(doc(as(MASTER), `users/${PLAYER}`)));
    await assertSucceeds(getDoc(doc(as(ADMIN), `users/${PLAYER}`)));
  });
  it('solo admin da de alta, con un rol válido', async () => {
    await assertSucceeds(setDoc(doc(as(ADMIN), 'users/nuevo@example.com'), { role: 'player', active: true, playerId: 'p9' }));
    await assertFails(setDoc(doc(as(ADMIN), 'users/raro@example.com'), { role: 'dios', active: true }));
    await assertFails(setDoc(doc(as(MASTER), 'users/nuevo2@example.com'), { role: 'player', active: true }));
    await assertFails(setDoc(doc(as(STRANGER), `users/${STRANGER}`), { role: 'admin', active: true }));
  });
  it('un jugador no se sube el rol', async () => {
    await assertFails(updateDoc(doc(as(PLAYER), `users/${PLAYER}`), { role: 'admin' }));
  });
  it('admin no se borra a sí mismo', async () => {
    await assertFails(deleteDoc(doc(as(ADMIN), `users/${ADMIN}`)));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), `users/${INACTIVE}`)));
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
    await assertFails(updateDoc(doc(db, 'sessions/s1'), { notes: 'x' }));
  });
  it('lee los datos comunes pero no los escribe', async () => {
    const db = as(PLAYER);
    await assertSucceeds(getDoc(doc(db, 'games/g1')));
    await assertSucceeds(getDoc(doc(db, 'players/p1')));
    await assertFails(setDoc(doc(db, 'games/g1'), { name: 'x', playerEditableKeys: ['name', 'might.pool'] }));
    await assertFails(setDoc(doc(db, 'players/p1'), { name: 'x' }));
  });
});
