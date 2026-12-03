# Gestor de Partidas de Rol — normas del proyecto

El usuario no programa: Claude desarrolla y mantiene el proyecto. Explicar en español, sin jerga innecesaria.

## Contexto
- Diseño completo en `docs/` (empezar por `docs/README.md`). Antes de cambiar algo de modelo, permisos o
  arquitectura, leer el documento correspondiente y **actualizarlo** en el mismo cambio. Decisiones nuevas → `docs/02-decisiones.md`.
- Estado del plan en `docs/06-fases.md`: actualizarlo al terminar cada fase.
- La ruta del proyecto anterior está en `scripts/migration/entrada/configuracion.json` (`proyectoAnterior`, carpeta ignorada por git): solo como referencia de funcionalidades y para la migración; se archivará.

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
- Preact 11 no añade `px` a los números en `style`: escribir `'40px'`, no `40`.
- Datos personales (correos, nombres reales) nunca en el repo, que es público: solo en `scripts/migration/entrada/` (ignorada) y en la base de datos.

## Comandos
Node está en `C:\Program Files\nodejs` y puede no estar en el PATH de bash: `export PATH="/c/Program Files/nodejs:$PATH"`.

- `npm run dev` · `npm run build` (comprueba tipos y compila) · `npm test`
- `npm run test:rules`: pruebas de las reglas de Firestore con el emulador. Necesita Java 21+: `export PATH="/c/Program Files/Java/jdk-23/bin:$PATH"` (el `java` por defecto del PC es la 11). Emulador en el puerto 8181 (el 8080 está ocupado en este PC).
- `npm run e2e`: la app completa con los emuladores (Auth + Firestore + reglas), datos ficticios y el recorrido
  `scripts/smoke.mjs` en Edge sin ventana. Necesita Java 23 en el PATH. Al añadir pantallas, ampliar el recorrido.
- `VITE_BACKEND=memory npx vite`: la app con datos ficticios en memoria (sin Firebase; rol con `VITE_DEMO_ROLE`).
  Vite no deja arrancar dos servidores del mismo proyecto a la vez: parar el anterior.
- Al cambiar `firebase/firestore.rules`: añadir o ajustar pruebas en `firebase/rules.test.ts`.
- Antes de dar algo por terminado: `npm run build`, `npm test` y, si toca pantallas o datos, `npm run e2e` sin errores.

## Git
- Rama `main`; publicación automática en GitHub Pages con cada push (cuando exista el workflow).
- Commit y push solo cuando el usuario lo pida.
