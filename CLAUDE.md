# Gestor de Partidas de Rol — normas del proyecto

El usuario no programa: Claude desarrolla y mantiene el proyecto. Explicar en español, sin jerga innecesaria.

## Contexto
- Diseño completo en `docs/` (empezar por `docs/README.md`). Antes de cambiar algo de modelo, permisos o
  arquitectura, leer el documento correspondiente y **actualizarlo** en el mismo cambio. Decisiones nuevas → `docs/02-decisiones.md`.
- Estado del plan en `docs/06-fases.md`: actualizarlo al terminar cada fase.
- El proyecto anterior está en `../fichas-ogoa` (solo como referencia de funcionalidades y para la migración; se archivará).

## Reglas
- **Idioma**: interfaz, textos y documentación en español. Código, identificadores, colecciones y campos en inglés.
- **Nada con derechos de autor en el repo** (plantillas de fichas, imágenes de juegos). Van a la base de datos.
- **Nada específico de un juego en el código**: los juegos, sus campos y layouts son datos. No usar nombres
  del proyecto anterior ni de un juego concreto en código, rutas, colecciones o textos fijos.
- **Solo `src/data/adapters/*` importa Firebase.** El resto usa las interfaces de `src/data/` (futuro traslado a PocketBase en un NAS).
- Lógica pura en `src/domain/` (sin Preact ni Firebase), con pruebas en Vitest.
- Rutas con `#` y rutas de archivos relativas (`base: './'`): la misma compilación sirve en GitHub Pages y en el NAS.
- Librerías desde npm, no desde CDNs.
- Permisos: los hace cumplir la base de datos (reglas de Firestore en `firebase/`), no solo la interfaz. Ver `docs/04-roles-permisos.md`.
- Saltos de línea LF (`.gitattributes`).

## Comandos
Node está en `C:\Program Files\nodejs` y puede no estar en el PATH de bash: `export PATH="/c/Program Files/nodejs:$PATH"`.

- `npm run dev` · `npm run build` (comprueba tipos y compila) · `npm test`
- `npm run test:rules`: pruebas de las reglas de Firestore con el emulador. Necesita Java 21+: `export PATH="/c/Program Files/Java/jdk-23/bin:$PATH"` (el `java` por defecto del PC es la 11). Emulador en el puerto 8181 (el 8080 está ocupado en este PC).
- Al cambiar `firebase/firestore.rules`: añadir o ajustar pruebas en `firebase/rules.test.ts`.
- Antes de dar algo por terminado: `npm run build` y `npm test` sin errores.

## Git
- Rama `main`; publicación automática en GitHub Pages con cada push (cuando exista el workflow).
- Commit y push solo cuando el usuario lo pida.
