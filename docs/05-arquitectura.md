# 5 · Arquitectura

## Tecnología

| Pieza | Elección | Por qué |
|---|---|---|
| Lenguaje | **TypeScript** | Detecta errores antes de publicar; el modelo de datos queda escrito y comprobado |
| Compilación | **Vite** | Rápido, sencillo; genera una web estática (`dist/`) |
| Interfaz | **Preact** + **@preact/signals** | Componentes como React pero de ~4 KB; nada pesado |
| Datos (hoy) | **Firebase**: Auth (Google) + Firestore | Gratuito, ya conocido |
| Datos (futuro) | **PocketBase** en Docker en el NAS (previsto) | Un contenedor con base de datos, login con Google y archivos |
| Pruebas | **Vitest** | Para la lógica (estadísticas, migración, permisos de campos) |
| PDF / imagen / zip | `jsPDF`, `html2canvas`, `JSZip` desde npm, cargados solo al usarlos | Sin depender de CDNs (importante para el NAS) |
| Publicación | GitHub Actions → GitHub Pages | Cada `push` a `main` compila y publica |

Requisitos para trabajar en local: Node.js (instalado en `C:\Program Files\nodejs`).

## Capas

```
┌───────────────────────────────────────────────┐
│ features/   pantallas (juegos, partidas, …)   │  Preact
├───────────────────────────────────────────────┤
│ domain/     tipos y lógica pura               │  sin dependencias: estadísticas,
│             (modelo, cálculos, validaciones)  │  reglas de negocio, aplanado de valores…
├───────────────────────────────────────────────┤
│ data/       capa de acceso (interfaces)       │  Repos, Auth, Images
│   adapters/firebase/   ← hoy                  │
│   adapters/pocketbase/ ← NAS (futuro)         │
└───────────────────────────────────────────────┘
```

**Regla de oro:** solo `src/data/adapters/*` importa Firebase. El resto de la app habla con las
interfaces de `src/data/types.ts` (resumen):

```ts
interface Repo<T> {
  list(filter?); get(id); create(data, id?); set(id, data);
  update(id, patch);          // un campo con valor undefined se quita
  updatePaths(id, { 'values.fuerza': '12' });   // cambia solo esas rutas (fichas: guardado por campo)
  remove(id); newId();
  watch(cb, onError, filter?); watchOne(id, cb, onError);   // cambios en tiempo real
}
interface AuthService { onChange(cb); signIn(); signOut(); }
interface Backend { name; auth; repos: { users, games, layouts, layoutImages, characters, portraits, characterNotes, players, adventures, campaigns, sessions, … }; batch(ops) }
```

`src/data/index.ts` carga el adaptador según `src/config.ts` (variables `VITE_*`). Adaptadores:

- `adapters/firebase/`: el real. Con `VITE_FIREBASE_EMULATORS=1` (solo en desarrollo) usa los emuladores locales.
- `adapters/memory/`: solo desarrollo (`VITE_BACKEND=memory`), con datos ficticios y sin login real; el rol
  se elige con `VITE_DEMO_ROLE`. No entra en la web publicada. Demuestra que las pantallas no dependen de Firebase.
- `adapters/pocketbase/`: futuro (NAS). Pasar al NAS = escribirlo y cambiar la configuración; las pantallas no se tocan.

Las imágenes (plantillas de página y retratos) se guardan **cada una en su documento con clave propia**
(`layoutImages`, `portraits`): hoy son JPEG comprimidos (`src/lib/images.ts`) dentro de Firestore; en el NAS
podrán ser archivos en disco sin cambiar las pantallas.

## Estructura de carpetas

```
GestorPartidasRol/
├── CLAUDE.md                 normas del proyecto (para trabajar con Claude)
├── README.md
├── docs/                     visión, decisiones, modelo, permisos, arquitectura, fases, migración, infraestructura
├── mockups/                  maquetas de estilo (no forman parte de la app)
├── public/                   archivos que se copian tal cual: icono, favicon, manifest
├── index.html
├── src/
│   ├── main.tsx              arranque
│   ├── config.ts             configuración (adaptador de datos, Firebase…)
│   ├── app/                  marco de la app: rutas (#), menú, sesión, avisos
│   ├── domain/               tipos y lógica pura (sin Preact ni Firebase): fichas, campos,
│   │                         time.ts (fechas, horas y formatos), campaigns.ts (sesiones, progreso, asistencia)
│   │                         stats.ts (filtros, agrupaciones, series y rankings de las estadísticas)
│   │                         y backup.ts (formato de copia, limpieza previa y unión de jugadores)
│   ├── data/                 interfaces + adapters/firebase (+ pocketbase en el futuro)
│   ├── features/             una carpeta por pantalla/área:
│   │   ├── games/  layouts/ (editor)  styles/ (estilo de texto)  characters/
│   │   ├── groups/  players/  users/  settings/ (listas y copia de seguridad)  home/
│   │   ├── adventures/ (aventuras y campañas, cada una en su pantalla)  campaigns/ (partidas, sesiones, asistencia)
│   │   └── stats/ (estadísticas: filtros, cifras, gráficos y tablas)
│   ├── sheet/                dibujo de la ficha sobre su layout (pantalla, impresión, PDF e imagen)
│   ├── ui/                   componentes comunes y estilos (variables de diseño en `theme.css`; gráficos SVG en `charts.tsx`)
│   └── lib/                  utilidades del navegador (compresión de imágenes, descargar y elegir archivos)
├── firebase/                 reglas e índices de Firestore (se despliegan con la CLI de Firebase)
├── scripts/migration/        conversión de los datos de la web anterior (`convertir.mjs`)
└── .github/workflows/        publicación en GitHub Pages
```

## Pruebas

| Comando | Qué prueba |
|---|---|
| `npm test` | Lógica pura (`src/domain`) con Vitest |
| `npm run test:rules` | Reglas de Firestore en el emulador: qué puede leer/escribir cada rol |
| `npm run e2e` | La app entera como se publica: emuladores de Auth y Firestore con las reglas reales, datos ficticios, login de Google simulado, y el recorrido de `scripts/smoke.mjs` con Edge |
| `npm run smoke -- <url>` | El mismo recorrido contra una app ya arrancada (p. ej. `VITE_BACKEND=memory npx vite`) |

Nada de esto toca los datos reales. Los emuladores necesitan Java 21+ (ver `CLAUDE.md`).

## Futuro NAS (Docker)

Previsto, sin fecha:

- Contenedor **PocketBase**: base de datos, login con Google (OAuth2), archivos (imágenes) y reglas de acceso por rol.
- Contenedor **nginx** con la web compilada (`dist/`), o la propia PocketBase sirviendo la web.
- Acceso desde Internet con un túnel (p. ej. Cloudflare Tunnel, con HTTPS y sin abrir puertos) y un dominio.
- Migración Firebase → NAS con la copia de seguridad completa de la app (formato propio, independiente del backend).
- Copias de seguridad del NAS: a cargo nuestro.

Para no cerrarnos puertas desde ya: nada de funciones exclusivas de Firebase en la lógica, rutas con `#`,
librerías empaquetadas (no CDNs) y la copia de seguridad como formato de intercambio.
