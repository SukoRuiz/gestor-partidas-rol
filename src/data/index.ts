/* Elige el backend según la configuración (src/config.ts). Cada uno se carga solo si se usa. */
import { config } from '@/config';
import type { Backend } from './types';

export async function loadBackend(): Promise<Backend> {
  if (import.meta.env.DEV && import.meta.env.VITE_BACKEND === 'memory') {
    return (await import('./adapters/memory')).createMemoryBackend();
  }
  switch (config.backend) {
    case 'firebase':
    default:
      return (await import('./adapters/firebase')).createFirebaseBackend();
  }
}

export type * from './types';
