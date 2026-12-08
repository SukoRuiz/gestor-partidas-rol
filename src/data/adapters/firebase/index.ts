/* Backend Firebase: Auth con Google + Firestore.
 * Es el único sitio de la app que importa Firebase (ver CLAUDE.md). */
import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider, browserPopupRedirectResolver, connectAuthEmulator, getAuth, onAuthStateChanged, signInWithPopup, signOut,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, deleteField, doc, getDoc, getDocs, increment, initializeFirestore, memoryLocalCache,
  onSnapshot, persistentLocalCache, persistentMultipleTabManager, query, setDoc, updateDoc, where, writeBatch,
  type DocumentData, type DocumentSnapshot, type Query,
} from 'firebase/firestore';
import { config } from '@/config';
import type { WithId } from '@/domain/types';
import { COLLECTIONS, type AuthService, type Backend, type BatchOp, type Collections, type CollectionName, type Filter, type Repo } from '../../types';

export function createFirebaseBackend(): Backend {
  const app = initializeApp(config.firebase);
  const auth = getAuth(app);
  const emulators = config.useEmulators;
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    // copia local en el navegador: arranque rápido y lectura sin conexión (no con los emuladores de prueba)
    localCache: emulators ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (emulators) {
    // pruebas en local (npm run e2e): nada sale del PC
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8181);
  }

  /** En un cambio, `undefined` significa "quitar el campo". Las claves con punto son rutas ("values.fuerza"). */
  const patchData = (patch: object) =>
    Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? deleteField() : v]));

  const now = () => new Date().toISOString();
  const who = () => auth.currentUser?.email?.toLowerCase() ?? '';

  const authService: AuthService = {
    onChange(cb) {
      return onAuthStateChanged(auth, u =>
        cb(u?.email ? { email: u.email.toLowerCase(), name: u.displayName ?? u.email, photoURL: u.photoURL ?? undefined } : null));
    },
    async signIn() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    },
    signOut: () => signOut(auth),
  };

  function repo<K extends CollectionName>(name: K): Repo<Collections[K]> {
    type T = Collections[K];
    const col = collection(db, name);
    const fromSnap = (d: DocumentSnapshot<DocumentData>) => ({ ...(d.data() as T), id: d.id }) as WithId<T>;
    const q = (filter?: Filter): Query<DocumentData> => (filter ? query(col, where(filter.field, filter.op, filter.value)) : col);
    return {
      async list(filter) {
        return (await getDocs(q(filter))).docs.map(fromSnap);
      },
      async get(id) {
        const d = await getDoc(doc(col, id));
        return d.exists() ? fromSnap(d) : null;
      },
      async create(data, id) {
        const ref = id ? doc(col, id) : doc(col);
        await setDoc(ref, { ...data, createdAt: now(), updatedAt: now(), updatedBy: who() });
        return ref.id;
      },
      set: (id, data) => setDoc(doc(col, id), { ...data, updatedAt: now(), updatedBy: who() }),
      update: (id, patch) => updateDoc(doc(col, id), { ...patchData(patch), updatedAt: now(), updatedBy: who() }),
      updatePaths: (id, paths) => updateDoc(doc(col, id), { ...patchData(paths), updatedAt: now(), updatedBy: who() }),
      remove: id => deleteDoc(doc(col, id)),
      watch(cb, onError, filter) {
        return onSnapshot(q(filter), s => cb(s.docs.map(fromSnap)), onError);
      },
      watchOne(id, cb, onError) {
        return onSnapshot(doc(col, id), d => cb(d.exists() ? fromSnap(d) : null), onError);
      },
      newId: () => doc(col).id,
    };
  }

  async function batch(ops: BatchOp[]) {
    const meta = { updatedAt: now(), updatedBy: who() };
    // Firestore admite hasta 500 escrituras por lote
    for (let i = 0; i < ops.length; i += 450) {
      const b = writeBatch(db);
      for (const o of ops.slice(i, i + 450)) {
        const ref = doc(db, o.col, o.id);
        if (o.op === 'delete') b.delete(ref);
        else if (o.op === 'set') b.set(ref, { createdAt: now(), ...o.data, ...meta });
        else if (o.op === 'increment') b.set(ref, { ...Object.fromEntries(Object.entries(o.data).map(([k, v]) => [k, increment(v)])), ...meta }, { merge: true });
        else b.update(ref, { ...patchData(o.data), ...meta });
      }
      await b.commit();
    }
  }

  return {
    name: 'Firebase',
    auth: authService,
    repos: Object.fromEntries(COLLECTIONS.map(c => [c, repo(c)])) as Backend['repos'],
    batch,
  };
}
