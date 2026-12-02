import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath, URL } from 'node:url';

// `base` relativo: la misma compilación sirve en GitHub Pages (/gestor-partidas-rol/)
// y en el futuro en el NAS (raíz de un dominio). Las rutas de la app van con # (hash).
export default defineConfig({
  base: './',
  plugins: [preact()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { outDir: 'dist', sourcemap: true },
});
