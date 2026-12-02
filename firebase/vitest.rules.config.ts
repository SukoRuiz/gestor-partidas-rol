import { defineConfig } from 'vitest/config';

// Solo las pruebas de reglas de Firestore; se lanzan con el emulador (npm run test:rules).
export default defineConfig({
  test: {
    include: ['firebase/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
