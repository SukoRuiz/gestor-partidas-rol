# 6 · Fases

| Fase | Contenido | Estado |
|---|---|---|
| **0 · Organización** | Documentación, decisiones, esqueleto del proyecto, icono, maquetas de estilo | ✅ hecho |
| **1 · Estilo** | Maqueta B «Cofre» elegida → variables de diseño (`src/ui/theme.css`), tipografías y guía ([09-estilo.md](09-estilo.md)) | ✅ hecho |
| **2 · Infraestructura** | Repo GitHub ✅, publicación automática ✅, proyecto Firebase ✅, reglas de Firestore con pruebas y publicadas ✅, primer admin ✅ | ✅ hecho |
| **3 · Núcleo** | Capa de datos (Firebase), login y usuarios/roles, marco de la app (menú, rutas), juegos con editor de campos, jugadores, grupos, listas editables. Pruebas: lógica, reglas y recorrido completo con emuladores | ✅ hecho |
| **4 · Fichas y layouts** | Visor/edición de fichas, editor de layouts (zonas no imprimibles, estilos de Markdown con vista previa), impresión / PDF / imagen, notas solo master, estado de la ficha. Pruebas: también la vista de jugador con las reglas reales | ✅ hecho |
| **5 · Aventuras, partidas y sesiones** | Aventuras en cada juego; partidas con juego, aventura, grupo (o sin grupo), master y jugadores de otros grupos; sesiones con horario previsto y real, pausas y asistencia; avance y ritmo (plan, estimación de fin, retraso); layout de la partida e impresión / PDF de todas sus fichas; próximas sesiones en el inicio; partidas en la página de cada jugador y grupo | ✅ hecho |
| **6 · Estadísticas** | Sección «Datos» y pestaña en cada juego y partida, enlaces desde grupo y jugador. Filtros por periodo, juego, aventura, grupo, master, partida y jugador; cifras, horas por sesión y por mes, avance de la aventura, asistencia, fichas por estado, tablas por partida, juego, aventura, grupo, master, jugador, horas por jugador y juego, y sesiones | ✅ hecho |
| **7 · Migración y puesta en marcha** | Copia de seguridad en Ajustes (descargar e importar, vaciando antes y conservando usuarios, listas y master) y conversor de la web anterior (`scripts/migration/convertir.mjs`). Datos reales migrados el 2026-12-04 y comprobados por el usuario. Retrato: alineación horizontal y vertical; zonas vacías sin texto de ayuda. Queda archivar el proyecto anterior | ✅ hecho |
| **8 · Vista de jugador** | Interfaz del rol jugador (las reglas ya existen desde la fase 3) | |
| **9 · Nuevos juegos** | Cthulhu y otros: campos y layouts a partir de imágenes de sus fichas | |
| Futuro | Traslado al NAS (Docker) | |

La migración (fase 7) se puede ensayar antes, con una copia de los datos, en cuanto existan las fases 3–5.

## Mejoras pendientes (sin fase fija)

No son necesarias para que la app funcione; se harán cuando encajen.

| Mejora | Detalle |
|---|---|
| Animación del mimic | Estudiar si es viable animar el cofre-mimic del logo (sprite o vídeo MP4/WebM): una animación al pasar el ratón por encima y otra que se lance sola cada cierto tiempo. Comprobar peso, calidad en pantallas pequeñas y que respete «reducir movimiento» del sistema. |
| Imprimir varias fichas a la vez | Todas las de una partida o una selección (encaja en la fase 5). |
| Exportar e importar layouts | Como archivo, para copiarlos entre juegos o guardarlos aparte. |
| Nombre visible del usuario | Mostrar el nombre del jugador vinculado en lugar del de la cuenta de Google. |
