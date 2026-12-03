# 2 · Decisiones

Registro de decisiones tomadas. Si una cambia, se tacha y se añade la nueva con fecha.

| # | Fecha | Decisión | Motivo |
|---|---|---|---|
| D1 | 2026-12-02 | Proyecto nuevo, **historial de git limpio**. El proyecto anterior se conserva aparte y se archivará. | Se rehace todo; el historial antiguo contiene plantillas con derechos y nombres del proyecto anterior. |
| D2 | 2026-12-02 | Nombre: **Gestor de Partidas de Rol**. Identificador técnico: `gestor-partidas-rol` (repo, Firebase, URL). | |
| D3 | 2026-12-02 | Ningún nombre del proyecto anterior (ni del juego concreto) en código, repo o web. Los juegos son **datos**. | El gestor es genérico. |
| D4 | 2026-12-02 | **Nada con derechos de autor en el repo** (plantillas de fichas, imágenes de juegos). Se suben a la base de datos desde la web. | El repo es público (GitHub Pages gratuito). |
| D5 | 2026-12-02 | Solo español. Código e identificadores en inglés; interfaz y documentación en español. | Convención estándar; evita acentos en el código. |
| D6 | 2026-12-02 | **Vite + TypeScript + Preact** (+ signals). Sin frameworks pesados. | Estructura y comprobación de tipos; resultado estático que se sirve igual en GitHub Pages que en un nginx del NAS. |
| D7 | 2026-12-02 | **Firebase** (Auth con Google + Firestore) de momento. **Proyecto Firebase nuevo**. | Ya funciona y es gratuito. |
| D8 | 2026-12-02 | **Capa de acceso a datos intercambiable**: la app nunca usa Firebase directamente. | Futuro traslado al NAS con Docker (base de datos y web), probablemente PocketBase. |
| D9 | 2026-12-02 | **Imágenes comprimidas en la base de datos** (como ahora), cada una en su documento, tratadas como "archivo con id". | Sin plan de pago; fácil de pasar a archivos en el NAS. |
| D10 | 2026-12-02 | Rutas con `#` (hash) y `base` relativo. | Funciona sin configurar el servidor, en Pages y en el NAS. |
| D11 | 2026-12-02 | Cada juego define sus campos **como datos, desde la web**. Cada edición distinta, si la hubiera, es otro juego. | Añadir juegos sin programar. |
| D12 | 2026-12-02 | Una partida = una aventura. La continuación de una aventura es otra aventura y otra partida (con los mismos personajes o no). | Simplicidad. |
| D13 | 2026-12-02 | La partida tiene **master** (un jugador). Puede haber varios masters. | |
| D14 | 2026-12-02 | Listas de **duración** y **origen** de aventura **editables**, con valores de inicio. | |
| D15 | 2026-12-02 | Ficha con **estado**: activa, muerta, retirada. | No borrar personajes caídos. |
| D16 | 2026-12-02 | Roles **admin / master / jugador** desde el principio, con login de Google. Los accesos se gestionan **desde la web** (no en las reglas). | Hacerlo después obligaría a rehacer modelo y reglas. |
| D17 | 2026-12-02 | El jugador ve sus fichas, sus partidas y sus sesiones (sin editar). Edita el retrato y los campos marcados "editables por el jugador" en el juego. | |
| D18 | 2026-12-02 | **Zona no imprimible** (propiedad de la zona en el layout): se ve en digital, en papel sale en blanco para rellenar a lápiz. | |
| D19 | 2026-12-02 | **Notas "solo master"** de la ficha, guardadas aparte (el jugador no puede leerlas). | Firestore no oculta parte de un documento. |
| D20 | 2026-12-02 | **Estilo de Markdown** por juego (por defecto) y por layout (lo sustituye en lo que cambie): general + por elemento, con vista previa. | Cada juego con su aspecto. |
| D21 | 2026-12-02 | Antes de construir la interfaz, **maquetas de estilo** (`mockups/`) para elegir. | Se rehace toda la interfaz; evitar diseñarla dos veces. |
| D22 | 2026-12-02 | Icono de la app: el **mimic** (original en `Rol/Mimic`, fuera del repo). | Icono genérico de rol. |
| D23 | 2026-12-02 | Migración: una **aventura por cada partida** antigua y **un grupo** con todos los jugadores; luego se retoca a mano. | |
| D24 | 2026-12-02 | Estilo de la interfaz: **maqueta B «Cofre»** (colores del mimic, barra de iconos). Ver [09-estilo.md](09-estilo.md). | Elegida entre tres maquetas. |
| D25 | 2026-12-02 | **Datos personales nunca en el repo** (correos, nombres reales de jugadores). Los de la migración están en `scripts/migration/entrada/configuracion.json`, ignorado por git; los correos de acceso viven en la colección `users`. | El repo es público. |
| D26 | 2026-12-02 | Tipografías incluidas en la app (`@fontsource`), no desde Google Fonts. | Sin depender de terceros (NAS). |
| D27 | 2026-12-03 | Un layout puede tener **páginas sin imagen** de plantilla (en blanco, con la proporción del papel). | Fichas solo digitales y pruebas sin subir plantillas. |
| D28 | 2026-12-03 | Cada cambio de una ficha se guarda **por su ruta** (`values.clave`) poco después de escribir. Las claves de campo **no llevan puntos**. | Dos personas pueden tocar campos distintos a la vez sin pisarse. |
| D29 | 2026-12-03 | El juego elige qué campo es el **nombre del personaje** (`nameFieldKey`; si no, el primer texto llamado "Nombre"). El jugador puede cambiar la copia `name` solo si ese campo es editable por el jugador. | Listas y búsquedas sin depender de un nombre de campo fijo. |
| D30 | 2026-12-03 | Un juego **con fichas no se puede borrar**; al borrarlo se borran también sus layouts e imágenes. Borrar un layout no toca las fichas. | No dejar datos huérfanos ni perder fichas por error. |
| D31 | 2026-12-03 | Textos largos con un **editor en ventana** (barra de formato y vista previa), no dentro de la zona. | La zona puede ser diminuta en pantalla (y en el móvil). |
| D32 | 2026-12-03 | Imprimir con el diálogo del navegador; **PDF e imágenes** con jsPDF, html2canvas-pro y JSZip (npm), cargados solo al exportar. ~200 ppp. | Sin servidor; no pesan en el arranque. |
| D33 | 2026-12-03 | Tipografías para las fichas incluidas en la app: Nunito Sans, Fredoka, Crimson Pro, IM Fell English, Special Elite, Caveat y monoespaciada (licencias libres). | Estilos de texto variados sin depender de Google Fonts (D26). |
| D34 | 2026-12-03 | Horas, minutos y periodicidad de partidas y sesiones se guardan **como números**; fechas y horas como texto (`AAAA-MM-DD`, `HH:MM`). Se escriben con coma decimal. | Cálculos y estadísticas sin convertir textos. |
| D35 | 2026-12-03 | La sesión se edita en una **ventana con «Guardar»** (no al vuelo) y se guarda entera, con su `memberIds` recalculado. Cambiar los jugadores de una partida actualiza en bloque los `memberIds` de sus sesiones. | Es un registro: mejor revisarlo antes; los permisos del jugador dependen de `memberIds`. |
| D36 | 2026-12-03 | El **master se elige en cada partida** (por defecto, el jugador del usuario). El grupo es opcional («Sin grupo») y se pueden añadir jugadores de otros grupos. | Mesas mixtas y one-shots sueltos. |
| D37 | 2026-12-03 | **No se borra** un jugador, grupo, aventura o juego que use alguna partida (se avisa con cuáles); borrar una partida borra sus sesiones. Borrar una ficha la quita de partidas y sesiones. | No dejar datos huérfanos. |
| D38 | 2026-12-03 | La ficha se abre con el layout de su **partida activa más reciente**; la partida puede elegir layout propio (si no, el del juego). Se pueden imprimir o sacar en PDF todas las fichas de una partida. | La misma ficha puede usarse con hojas distintas según la mesa. |
| D39 | 2026-12-03 | **Progreso** de una partida: horas jugadas frente a las **horas previstas de su aventura** (D40). Con la duración media real de las sesiones: plan = sesiones a la periodicidad prevista desde el inicio (fin previsto y marca de «lo esperado hoy»); estimación = al ritmo real (días medios entre sesiones). El retraso compara ambas fechas. Sin horas previstas no hay barra. | Probado en `domain/campaigns.test.ts`. |
| D40 | 2026-12-03 | Las **horas previstas** se definen en la **aventura** (`plannedHours`), no en la partida ni en la sesión. La sesión solo tiene su **horario de juego** (inicio, fin, pausas o duración); desaparecen el horario previsto de la sesión y la duración prevista por sesión de la partida. | La comparación que interesa es horas previstas de la aventura frente a horas jugadas. Se pueden cambiar desde la aventura o desde los datos de la partida. |
| D41 | 2026-12-03 | Los jugadores tienen la marca **«Es master»**. Solo ellos se proponen como master de una partida y para vincular a un usuario con rol master (el que ya estuviera se conserva, avisando). | Elegir master sin buscar entre todos los jugadores. |
| D42 | 2026-12-03 | Al crear una partida (o añadir un jugador) se le asigna su **ficha activa de ese juego** (la más reciente si tiene varias). La partida **avisa** de los jugadores sin ficha asignada. | Lo normal es que ya tengan ficha; evita partidas a medias sin darse cuenta. |
| D43 | 2026-12-03 | **Estadísticas** en su sección («Datos») y dentro de cada juego y partida (pestaña), con enlaces desde grupo y jugador (`#/estadisticas/grupo/<id>`…). Filtros: periodo (año o desde el principio), juego, aventura, grupo, master, partida y jugador. El año limita las sesiones; con jugador, cuentan las sesiones en las que estaba convocado o dirigía. | Elegido por el usuario: año + desde siempre. |
| D44 | 2026-12-03 | Además de horas, asistencia, periodicidad y avance: **horas por jugador y juego**, **fichas por estado** y **ranking de masters**. | Elegidos por el usuario. |
| D45 | 2026-12-03 | **Gráficos propios en SVG** (`src/ui/charts.tsx`), sin librería: columnas, línea de avance, barras de proporción. Una serie = oro; los estados de las fichas usan azul, naranja y violeta (comprobados para daltonismo sobre los paneles). Aviso al pasar el ratón o con el teclado; los datos también en tablas. | Ligero, sin dependencias y con el estilo de la app. |
