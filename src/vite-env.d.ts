/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'firebase' (por defecto) o, solo en desarrollo, 'memory' (datos de ejemplo, sin tocar nada real). */
  readonly VITE_BACKEND?: string;
  /** Rol del usuario de ejemplo con el backend en memoria: admin, master o player. */
  readonly VITE_DEMO_ROLE?: string;
  /** '1' = conectar con los emuladores locales de Firebase (solo desarrollo y pruebas). */
  readonly VITE_FIREBASE_EMULATORS?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
