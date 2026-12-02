/* Configuración de la app.
 *
 * `backend` elige el adaptador de la capa de datos (src/data/adapters/*). Hoy solo hay Firebase;
 * en el futuro, PocketBase en el NAS (ver docs/05-arquitectura.md).
 *
 * La configuración de Firebase no es secreta: la seguridad de los datos la ponen las reglas de
 * Firestore (firebase/firestore.rules). Se puede sustituir con variables VITE_FIREBASE_* (p. ej. en
 * un .env.local) para apuntar a otro proyecto.
 */
const env = import.meta.env;

export type Backend = 'firebase';

export const config = {
  backend: (env.VITE_BACKEND ?? 'firebase') as Backend,
  /** Solo en desarrollo: usar los emuladores locales de Firebase (npm run e2e). */
  useEmulators: import.meta.env.DEV && env.VITE_FIREBASE_EMULATORS === '1',
  firebase: {
    apiKey: env.VITE_FIREBASE_API_KEY ?? 'AIzaSyDcNy_8iY5vWNJcflHkoBPYHTiy-9kNar8',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? 'gestor-partidas-rol.firebaseapp.com',
    projectId: env.VITE_FIREBASE_PROJECT_ID ?? 'gestor-partidas-rol',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? 'gestor-partidas-rol.firebasestorage.app',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '619296241187',
    appId: env.VITE_FIREBASE_APP_ID ?? '1:619296241187:web:bd4824b09722b791b56396',
  },
} as const;
