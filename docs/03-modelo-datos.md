# 3 · Modelo de datos

Borrador para revisar antes de programar. Los nombres de colecciones y campos están en inglés (D5);
entre paréntesis, el nombre en la interfaz.

```
games ─┬─ layouts ── layoutImages
       ├─ adventures ── adventureNotes (privado de master: notas y enlaces)
       └─ characters ── portraits, characterNotes (privado de master)

groups ── players ─┬─ playerContacts (correo y teléfono: staff y el propio jugador)
                   └─ playerNotes (privado de master)

campaigns (partidas) = game + adventure + group + master + members[player, character] + layout
   └─ sessions ─┬─ sessionNotes (privado de master)
                └─ sessionImages (fotos: las ven los jugadores de la sesión)

users (acceso) ── player
config/lists (listas editables)
```

Todos los documentos llevan `createdAt`, `updatedAt` y `updatedBy` (correo). Las fechas, en ISO (`2026-12-02`).

## Juego · `games/{id}`

| Campo | Tipo | Notas |
|---|---|---|
| `name` | texto | "La Llamada de Cthulhu" |
| `shortName` | texto | Para listas y etiquetas: "Cthulhu" |
| `description` | texto | |
| `color` | texto | Color de la etiqueta del juego en la interfaz |
| `defaultLayoutId` | id | Layout por defecto (fichas que no están en ninguna partida) |
| `nameFieldKey` | clave | Campo que es el nombre del personaje (se copia en `characters.name`). Si no se elige, el primer campo de texto llamado "Nombre" |
| `textStyle` | `TextStyle` | Estilo de Markdown por defecto (ver abajo) |
| `fields` | `FieldDef[]` | Catálogo de campos de la ficha, por grupos |
| `playerEditableKeys` | lista | Copia de las `key` de los campos con `playerEditable` (la usan las reglas de seguridad; la mantiene la app) |
| `active` | sí/no | |

**`FieldDef`** (un campo de la ficha):

| Propiedad | Notas |
|---|---|
| `key` | Identificador único en el juego (`vigor-reserva`, `habilidades`). No cambia nunca: es donde se guarda el valor. **Sin puntos**: el punto separa rutas al guardar (`values.vigor-reserva`). |
| `label` | "Vigor: reserva actual" |
| `group` | Grupo en el editor: "Identidad", "Reservas"… |
| `kind` | `text` (una línea) · `longText` (Markdown) · `number` · `check` (✕) · `dot` (●) · `steps` (inicial + incrementos) · `portrait` · `table` · `formula` (se calcula con otros campos) |
| (tipos de zona) | Cómo se puede dibujar en un layout, según el tipo (`zoneKindsFor`): un `text` también como `longText`, un `check` como `dot`, unos `steps` como `text` (muestra el total), una `formula` como `text` (solo lectura)… |
| `defaults` | Tamaño de letra y alineación al crear una zona |
| `table` | Solo tablas: `rows` y `columns: [{ key, label, kind, width }]` |
| `formula` | Solo fórmulas: texto como `abajo({fue} / 2)`. Usa otros campos por su clave entre llaves, `+ − * /`, paréntesis y las funciones `abajo`, `arriba`, `redondear`, `abs`, `min`, `max` (argumentos con `;` o `,`). **No se guarda en la ficha**: se calcula al dibujarla, imprimirla o listarla (`domain/formula.ts`). Vacía si falta un valor, no es un número o se divide entre cero. Admite números, textos con un número, incrementos (su total), casillas (1/0) y otras fórmulas; no admite círculos. Nunca es editable por el jugador. |
| `playerEditable` | sí/no: el jugador puede modificarlo |

El editor de campos permite **crear campos en bloque** (pegar una lista, una por línea), pensando en
fichas con decenas de habilidades fijas.

**`TextStyle`** (estilo de Markdown): `base` (fuente, tamaño, color, interlineado) y un estilo por
elemento: `h1`, `h2`, `h3`, `strong`, `em`, `list`, `quote`, `hr`. Cada uno con las propiedades que quiera
cambiar (fuente, tamaño relativo, color, peso, estilo, mayúsculas, márgenes). Lo que no se define se hereda.

## Layout · `layouts/{id}` y `layoutImages/{layoutId}__{pageId}`

| Campo | Notas |
|---|---|
| `gameId` | **Solo vale para este juego** |
| `name` | "Ficha oficial A3" |
| `paper` | `A4` · `A3` · `Letter` |
| `textStyle` | `Partial<TextStyle>`: solo lo que cambia respecto al juego |
| `pages` | `[{ id, name, width, height, hasImage, zones: Zone[] }]`. `width`/`height` en px: los de la imagen de la plantilla o, si la página no tiene imagen (`hasImage: false`), 1000 px con la proporción del papel. La orientación sale de ahí |

**`Zone`**: `{ id, field, kind, x, y, w, h, fontSize?, align?, printable }`; las tablas, además, `rows` y
`columns: [{ key, width }]` (anchos relativos entre columnas). `printable: false` = se ve en pantalla, sale en blanco al imprimir o exportar.
`x`, `y`, `w`, `h` (y `width`/`height` de la página) son **px enteros** (D63); `fontSize` admite medios px.

La imagen de cada página va en `layoutImages` (`{ image }`, JPEG comprimido de menos de ~900 KB), aparte por tamaño.
Si se cambia la imagen por otra de distinto tamaño, las zonas se reescalan.

Al imprimir o exportar, cada página ocupa su papel (`paper`, en su orientación) entera, centrada.

## Aventura · `adventures/{id}`

| Campo | Notas |
|---|---|
| `gameId` | |
| `name` | |
| `source` | Libro, editorial, autor o enlace (texto libre) |
| `plannedHours` | Número opcional: horas de juego previstas para terminarla. Con ellas se mide el avance de **todas** sus partidas |
| `description` | |
| `sagaId`, `arcId`, `order` | Opcionales: la campaña a la que pertenece (sin ella, **aventura independiente**), su arco dentro de la campaña (si la campaña usa arcos) y su número de orden dentro del arco o de la campaña (D64) |

Ya no tiene duración ni origen (D64): las copias antiguas y los datos que los tenían se limpian solos.

## Campaña · `sagas/{id}` (D64)

| Campo | Notas |
|---|---|
| `gameId`, `name`, `description`, `source` | |
| `plannedHours` | Total estimado de toda la campaña; la app avisa si no coincide con la suma de las horas previstas de sus aventuras |
| `hasArcs` | Si agrupa sus aventuras en arcos narrativos |
| `arcs` | `[{ id, name, description }]` en orden. Los arcos solo existen dentro de su campaña |

El avance de cada grupo en la campaña se calcula con sus partidas y sesiones (`domain/sagas.ts › sagaProgress`).

## Notas y enlaces de la aventura · `adventureNotes/{adventureId}` (privado de master, D58)

`{ notes, links: [{ url, description }] }`. Los enlaces, solo `http`/`https` (`domain/privacy.ts › cleanUrl`).

## Ajustes · `config/privacy` (D66)

`{ adminMasterData }`: si los admin ven los datos privados de master. Lo activa un master; un admin solo lo desactiva.
(Las antiguas listas `config/lists` de duración y origen se han quitado, D64.)

## Jugador · `players/{id}`, `playerContacts/{id}` y `playerNotes/{id}`

- `players/{id}`: `name`, `active`, `isMaster` (puede dirigir: se propone como master de partidas y para usuarios con rol master). Lo pueden leer los jugadores de las mismas partidas (para ver nombres).
- `playerContacts/{id}`: `email`, `phone`. Lo ven admin, masters y el propio jugador, que lo puede cambiar (solo esos dos campos). Los demás jugadores, no.
- `playerNotes/{id}`: `notes` («Notas de master»). **Privado de master** (D58).

Un jugador puede ser master de unas partidas y jugador en otras.

## Grupo · `groups/{id}`

`name`, `description`, `playerIds: id[]`, `active`. Un jugador puede estar en varios grupos.

Las estadísticas por grupo se calculan con las partidas **de ese grupo** (no con sus miembros actuales),
para que el histórico no cambie si alguien entra o sale del grupo.

## Ficha · `characters/{id}`, `portraits/{id}`, `characterNotes/{id}`

| Campo | Notas |
|---|---|
| `gameId` | La ficha es de un juego |
| `playerId` | O vacío: ficha sin asignar |
| `name` | Copia del campo nombre, para listas y búsquedas |
| `status` | `active` · `dead` · `retired` |
| `values` | **Mapa plano** `clave de campo → valor`: `{ "nombre": "Jasper", "vigor-reserva": "12", "habilidades": [ { "name": "Trepar", "t": true } ] }`. Textos y números como texto; casillas `true`; tablas, lista de filas `{ columna: valor }` |

- Mapa plano a propósito: las reglas de seguridad pueden comprobar *qué claves* cambia un jugador y
  compararlas con los campos `playerEditable` del juego.
- `portraits/{id}`: `{ image, fit, x, y }` (JPEG comprimido; `fit` `cover` = rellenar la zona, `contain` = verla entera; `x`/`y` en % = encuadre o alineación: 0 izquierda/arriba, 50 centro, 100 derecha/abajo) aparte, para que las listas carguen rápido. Lo puede cambiar el jugador dueño de la ficha.
- Cada cambio de valor se guarda por su ruta (`values.clave`), así dos personas pueden tocar campos distintos a la vez sin pisarse.
- `characterNotes/{id}`: `{ notes }` (Markdown). **Privado de master** (D58).

## Partida · `campaigns/{id}`

| Campo | Notas |
|---|---|
| `name` | |
| `gameId`, `adventureId` | La aventura debe ser del mismo juego |
| `groupId` | Grupo con el que se juega (vacío = «Sin grupo») |
| `masterId` | Jugador que dirige (se elige en cada partida, entre los marcados como master) |
| `members` | `[{ playerId, characterId?, characterName? }]`: jugadores (del grupo o de fuera) y su personaje (del mismo juego). `characterName` es una copia del nombre del personaje para que los demás jugadores lo vean sin leer su ficha (D54) |
| `memberIds` | Copia de los `playerId` de `members` (para permisos y consultas; la mantiene la app) |
| `attendedIds` | Jugadores presentes en alguna sesión jugada (la mantiene la app; las reglas lo usan para saber quién puede valorar, D67/D68). Todos están en `members`: quien ha jugado no se puede quitar de la partida |
| `layoutId` | Opcional: layout de fichas (del mismo juego). Sin él, el del juego |
| `status` | `active` · `paused` · `finished`. En pausa cuenta como en curso (D73) |
| `description` | Texto libre. La partida **no guarda fechas** ni calendario (D75): empieza con su primera sesión jugada y, si está terminada, acaba con la última (D50) |

Las horas previstas no son de la partida sino de su aventura (`adventures.plannedHours`).

Cada jugador tiene **una ficha en la partida**, la misma en todas sus sesiones (D72).

El layout con el que se ve una ficha: el de la partida en curso con la sesión más reciente en la que está;
si no está en ninguna, el layout por defecto del juego.

## Sesión · `sessions/{id}`

| Campo | Notas |
|---|---|
| `campaignId` | |
| `memberIds` | Copia de los jugadores de la partida + los de la asistencia (para permisos) |
| `date`, `status` (`played` · `planned` · `cancelled`), `title` | Las canceladas no se numeran ni cuentan |
| `actualStart`, `actualEnd` | Horario de juego, horas `HH:MM` (el fin puede pasar de medianoche). En una sesión planificada, el inicio es la hora prevista; en una nueva se propone el de la sesión anterior. La sesión no tiene horas previstas propias |
| `breakMinutes`, `realHours` | Números opcionales: pausas a restar; o la duración real directa si no se apuntaron las horas |
| `attendance` | `{ [playerId]: { present, characterId? } }`: los convocados; `present: false` es una ausencia. `characterId` es copia de la ficha del jugador en la partida (D72) |
| `summary` | Resumen de lo que pasó: lo ven los jugadores de la partida |
| `characterLog` | Opcional: `{ [characterId]: texto }`, **apunte histórico** de cada personaje (D65): lo ven los jugadores de la partida; sale en la historia de la partida y en la de esa ficha |
| `characterFate` | Opcional: `{ [characterId]: 'dead' \| 'retired' }`, el personaje muere o se retira en esta sesión (D74): cambia el estado de la ficha y su jugador deja la partida. Lo ven los jugadores de la partida |
| `photos` | Opcional: ids de `sessionImages`, en orden (máximo 10, D62) |

Las notas de master de la sesión van en `sessionNotes/{sessionId}` (`{ notes, characters? }`, **privado de master**, D58): `characters` son las **notas de master por personaje** (`{ [characterId]: texto }`, D65).

En la asistencia solo hay jugadores de la partida (D68): añadir a alguien desde la sesión lo mete también en la partida.

## Valoración · `ratings`, `ratingTotals`, `ratingComments` (D67)

| Documento | Contenido | Quién lo lee |
|---|---|---|
| `ratings/{partida}__{jugador}` | `{ campaignId, playerId, score, dismissed }`: nota del 1 al 10 (0 = sin nota) y si la dejó «para otro momento» | Solo ese jugador (anónima) |
| `ratingTotals/{partida}` | `{ sum, count }`: suma y número de notas. El jugador la pone al día en el mismo lote que su nota, sumando y restando (sin leerla); las reglas comprueban que cuadra | Quien ve los datos de master |
| `ratingComments/{partida}__{jugador}` | `{ campaignId, playerId, comment, read }`: comentario para el master, con nombre; vuelve a «sin leer» cuando el jugador lo cambia | El jugador y quien ve los datos de master |

Las notas (`ratings`) no van en las copias de seguridad: nadie más que el jugador las puede leer.

Cada foto es un documento `sessionImages/{id}`: `{ sessionId, campaignId, image, width, height }` (JPEG comprimido,
como mucho 1600 px de lado y unos 400 KB, para no pasar de 1 MB por documento). Se borran con la sesión o la partida.
La **historia** de una partida o de un personaje no se guarda: se calcula con las sesiones jugadas (`domain/history.ts`).

## Usuario · `users/{email}`

| Campo | Notas |
|---|---|
| id del documento | El correo en minúsculas (se puede dar de alta antes de que la persona entre por primera vez) |
| `role` | `admin` · `master` · `player` |
| `playerId` | Jugador asociado (obligatorio para el rol jugador) |
| `active` | Quitar el acceso sin borrar |
| `masterDataAccess` | Antiguo (D58): ya no se usa. El permiso está en `config/privacy` (D66) y este campo se quita solo cuando entra un master |

Ver [04-roles-permisos.md](04-roles-permisos.md).

## Campos duplicados a propósito

Firestore no hace "joins", así que algunas cosas se copian y la app las mantiene al día:

- `characters.name` (de `values.name`)
- `games.playerEditableKeys` (de `fields[].playerEditable`)
- `campaigns.memberIds` (de `members`)
- `campaigns.members[].characterName` (del nombre de la ficha): al guardar los jugadores y, si un jugador cambia el nombre de su ficha, en cuanto entra un admin o master (`features/campaigns/sync.ts`)
- `sessions.memberIds` (de la partida + asistencia)

En el NAS (PocketBase, base de datos relacional) dejarán de hacer falta; la capa de datos las oculta.
