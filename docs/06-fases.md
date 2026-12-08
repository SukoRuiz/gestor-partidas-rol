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
| **8 · Vista de jugador** | Inicio del jugador (próximas sesiones, cifras, fichas y partidas activas), Partidas y Datos con solo lo suyo, compañeros con el nombre de su personaje (copia en la partida), nombre visible = el de su jugador. Pruebas: recorrido como jugadora con las reglas reales | ✅ hecho |
| **9 · Nuevos juegos** | Campos de fórmula (D56). Cthulhu 7.ª ed. (años 20): 351 campos y layout de 2 páginas generados desde el PDF oficial (D57), en un fichero para importar que está fuera del repo. Otros juegos: igual, a partir de su PDF o de imágenes | en curso |
| **10 · Privacidad, historia y layouts** | En tres bloques. **1** ✅ Datos privados de master (notas de jugadores, fichas, aventuras y sesiones; enlaces de aventura), acceso del admin solo si un master se lo da; el master gestiona usuarios y hace copias; contacto del jugador (correo y teléfono) que él mismo cambia; pestaña Datos del juego y pantalla de campos en rejilla con filtros (D58–D61). **2** ✅ Fotos de las sesiones (hasta 10) y pestaña Historia en la partida y en la ficha, con las notas de master del personaje (D62). **3** ✅ Rediseño del editor de layout: páginas en miniatura, edición de cada página al 70/30 con panel, estilos con vista previa, posiciones enteras y nuevos colores de zona (D63). Los campos de partida, aparcados (abajo) | ✅ hecho |
| **11 · Campañas, sesiones y valoraciones** | Sección Aventuras con **campañas** (arcos, orden, horas que deben cuadrar, avance por grupo, crear la partida de la siguiente aventura), sin duración ni origen (D64). **Sesión en su pantalla** que se guarda sola, con **apuntes por personaje** históricos y de master (D65, D69). Jugadores de sesión siempre en la partida, con arreglo de los datos (D68). Permiso del admin para los datos de master en Ajustes (D66). **Valoración** de las partidas terminadas: nota anónima y comentario para el master (D67). Cabecera compacta del editor de layout (D70). Revisión: aventura en su pantalla, botones por aventura en la campaña, cifras en el juego y buscadores en Juegos, Grupos y Jugadores (D71). Segunda revisión: ficha fija por partida (D72), en pausa = en curso y en rojo (D73), muerte y retirada en la sesión (D74), partida sin calendario y datos de la aventura con su arco (D75). Pruebas: lógica, reglas y recorrido completo (también votar como jugadora y leer como master) | ✅ hecho |
| Futuro | Traslado al NAS (Docker) | |

La migración (fase 7) se puede ensayar antes, con una copia de los datos, en cuanto existan las fases 3–5.

## Al terminar todas las fases

- **Archivar el proyecto anterior** (ruta en `configuracion.json` › `proyectoAnterior`): se deja para el final, cuando la app nueva esté completa. Los datos ya están migrados y comprobados.

## Mejoras pendientes (sin fase fija)

No son necesarias para que la app funcione; se harán cuando encajen.

| Mejora | Detalle |
|---|---|
| Animación del mimic | Animar el cofre-mimic del logo: una animación al pasar el ratón por encima y otra que se lance sola cada cierto tiempo. **Herramienta probada: Ludo.ai** (2026-12-04): su IA da buen resultado y genera vídeos MP4; hay muestras en `Rol/Mimic` (fuera del repo: «mimic jadeo.mp4», «mimic modisco.mp4», ~300 KB cada una). Falta: pasarlas a WebM/MP4 ligero (o sprite), comprobar calidad en pantallas pequeñas y respetar «reducir movimiento» del sistema. |
| Imprimir varias fichas a la vez | Todas las de una partida o una selección (encaja en la fase 5). |
| Exportar e importar layouts | Como archivo, para copiarlos entre juegos o guardarlos aparte. |
| Campos de partida | Ver el apartado siguiente. Hablado el 2026-12-06 y aparcado: complica bastante; se retomará si hace falta. |
| Encuestas | Ver «Encuestas (propuesta)» más abajo. Pedido el 2026-12-08 y aparcado. |
| Un único master | Pedido el 2026-12-08 como mejora futura: no tiene sentido más de un master; debería haber **un solo master**, que gestiona sus partidas de rol. Hoy puede haber varios (y «cualquier master» ve los comentarios de las valoraciones). Al hacerlo: limitar el rol master a una cuenta, revisar reglas, usuarios y la marca «Es master» de los jugadores. |

### Encuestas (propuesta)

**Qué se pidió (2026-12-08).** Después de la valoración de una partida (D67), el master podría pasar una **encuesta** a sus jugadores.

- El master **monta la encuesta**: preguntas de **texto libre**, **selectores** (una o varias opciones), **puntuación** y **sí / no**.
- Encuestas **genéricas por juego** (reutilizables en todas sus partidas).
- **Análisis de resultados**: resumen por pregunta (medias, recuentos, gráficos) y, si se quiere, comparación entre partidas.

**Ya preparado.** Los votos van por partida y jugador (`ratings`, `ratingComments`), con permisos de quién puede votar
(`attendedIds`) y avisos de pendientes en el inicio: una encuesta seguiría el mismo esquema (plantilla en el juego,
respuestas por partida y jugador, anónimas o con nombre según la pregunta).

### Campos de partida (propuesta aparcada)

**Qué se pidió.** Una pestaña «Campos de partida» en la partida: datos que no son de un personaje sino de la mesa
(p. ej. el nombre del barco, la fecha del calendario del juego, el dinero común, un mapa o el escudo del grupo).

- Cada campo tiene **código, descripción y tipo** (los mismos tipos que los campos del juego, también **imagen**).
- **No los edita el jugador**: solo admin y master.
- El **contenido es de cada partida**: la misma ficha muestra valores distintos según la partida con la que se abre.
- Se **colocan en el editor de layout** como cualquier otro campo y salen en la ficha (y al imprimir).
- En el editor de layout, sus zonas irían en **azul** (prioridad de color: seleccionada > no imprimible > **de partida** > editable por el jugador > normal).

**El problema.** El layout es del **juego** y se comparte entre partidas, pero estos campos serían de **una partida**:
al diseñar el layout no se sabe qué campos tendrá cada partida, y una partida podría no tener un campo que el layout dibuja.

**Propuesta para cuando se retome.**

1. **Catálogo en el juego**: los campos de partida se definen en el juego (como los de la ficha, en otro grupo o con una
   marca «de partida»). Así el editor de layout los conoce y los puede colocar; la partida no define campos, solo los rellena.
2. **Valores en la partida**: un documento aparte (p. ej. `campaignValues/{campaignId}` con `values` como mapa plano y,
   para las imágenes, documentos aparte como los retratos) que solo escriben admin y master; lo leen los jugadores de la partida.
3. **Ficha**: al abrirla desde una partida (o con la partida activa más reciente, D38) se juntan los valores de la ficha y
   los de la partida; sin partida, esas zonas salen vacías. Las fórmulas podrían usar campos de partida.
4. **Pestaña en la partida** con un formulario (o el layout) para rellenarlos.
5. **Pendiente de decidir**: si los valores de partida se copian en la copia de seguridad como el resto (sí, probablemente),
   qué pasa al cambiar una ficha de partida y si hace falta un layout «de partida» aparte (una hoja de grupo).
