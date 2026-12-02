/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath, URL } from 'node:url';

// `base` relativo: la misma compilación sirve en GitHub Pages (/gestor-partidas-rol/)
// y en el futuro en el NAS (raíz de un dominio). Las rutas de la app van con # (hash).
export default defineConfig({
  base: './',
  plugins: [preact()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { outDir: 'dist', sourcemap: true, chunkSizeWarningLimit: 800 }, // Firebase ocupa ~650 kB (190 kB comprimido)
  // Pruebas de la lógica (npm test). Las de reglas de Firestore van aparte (npm run test:rules).
  test: { include: ['src/**/*.test.{ts,tsx}'] },
});
