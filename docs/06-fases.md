# 6 · Fases

| Fase | Contenido | Estado |
|---|---|---|
| **0 · Organización** | Documentación, decisiones, esqueleto del proyecto, icono, maquetas de estilo | ✅ hecho |
| **1 · Estilo** | Maqueta B «Cofre» elegida → variables de diseño (`src/ui/theme.css`), tipografías y guía ([09-estilo.md](09-estilo.md)) | ✅ hecho |
| **2 · Infraestructura** | Repo GitHub ✅, publicación automática ✅, proyecto Firebase ✅, reglas de Firestore con pruebas y publicadas ✅, primer admin ✅ | ✅ hecho |
| **3 · Núcleo** | Capa de datos (Firebase), login y usuarios/roles, marco de la app (menú, rutas), juegos con editor de campos, jugadores, grupos, listas editables. Pruebas: lógica, reglas y recorrido completo con emuladores | ✅ hecho |
| **4 · Fichas y layouts** | Visor/edición de fichas, editor de layouts (zonas no imprimibles, estilos de Markdown con vista previa), impresión / PDF / imagen, notas solo master, estado de la ficha. Pruebas: también la vista de jugador con las reglas reales | ✅ hecho |
| **5 · Aventuras, partidas y sesiones** | Con juego, aventura, grupo, master y jugadores de otros grupos; avance y ritmo; layout de la partida e impresión de todas sus fichas | ⏳ siguiente |
| **6 · Estadísticas** | Dashboards: general, por juego, aventura, grupo, master, partida y jugador | |
| **7 · Migración y puesta en marcha** | Migrar los datos reales, comprobar, publicar, archivar el proyecto anterior | |
| **8 · Vista de jugador** | Interfaz del rol jugador (las reglas ya existen desde la fase 3) | |
| **9 · Nuevos juegos** | Cthulhu y otros: campos y layouts a partir de imágenes de sus fichas | |
| Futuro | Traslado al NAS (Docker) | |

La migración (fase 7) se puede ensayar antes, con una copia de los datos, en cuanto existan las fases 3–5.
