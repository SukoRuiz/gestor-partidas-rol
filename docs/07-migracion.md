# 7 · Migración de datos

Pasar **todo** lo de la web anterior: fichas, retratos, jugadores, partidas, sesiones, layouts (con sus
imágenes) y la definición de la ficha, que pasa a ser el primer juego.

## Origen

1. **Copia de seguridad** completa de la web anterior (botón *Copia de seguridad*): un `.json` con
   `characters` (con retrato), `players`, `campaigns`, `sessions` y los `layouts` guardados en la base de datos
   (con sus imágenes).
2. **Del código del proyecto anterior** (carpeta local, no del repo nuevo): los layouts incluidos en el
   código y sus imágenes de plantilla, y el catálogo de campos y tablas.

Los archivos de datos reales se dejan en `scripts/migration/entrada/` (ignorada por git: tienen datos personales).

## Proceso

1. Un script (`scripts/migration/`, Node) lee el origen y genera un `.json` en el **formato de copia de
   seguridad de la app nueva** (`scripts/migration/salida/`, también ignorada).
2. En la web nueva, un admin usa **Importar copia de seguridad**. Se sube con su propia sesión: no hacen
   falta claves de servicio ni secretos.
3. Se comprueban los totales (fichas, partidas, sesiones, horas) frente a la web anterior.

Se puede ensayar todas las veces que haga falta contra un proyecto vacío.

## Correspondencias

| Antes | Después |
|---|---|
| Catálogo de campos (`CATALOG`, `TABLES`) | **Juego** del proyecto anterior con sus `fields`. Las claves **sin puntos** (`might.pool` → `might-pool`): el punto separa rutas al guardar. Las mismas claves en los layouts y en `values` |
| Layouts incluidos en código + imágenes `img/` | `layouts` del juego (imágenes comprimidas en `layoutImages`). Si hay versión modificada guardada en la base de datos y es de la versión actual, se usa esa |
| Layouts creados en la web | `layouts` del juego, con sus imágenes |
| Zonas `{ k, f, x, y, w, h, fs, cls, cols }` | `Zone { id, field, kind, x, y, w, h, fontSize, align, printable: true, columns }`: `k` `md` → `longText`, `cb` → `check`, el resto igual; `cls: 'center'` → `align: 'center'`; `cols [{ c, w }]` → `columns [{ key, width }]` |
| `size` del layout | `paper` |
| `data.portraitFit`, `data.portraitPos` | `portraits/{id}`: `fit`, `x`, `y` |
| `characters.data` (objeto anidado) | `characters.values` (**mapa plano**: `data.might.pool` → `"might-pool"`; las tablas, como lista de filas) + `gameId`, `name`, `status: active` |
| `data.playerId` / `data.player` | `characters.playerId` |
| `portraits` | `portraits` |
| `players` (`name`, `contact`, `notes`, `active`) | `players` (`name`, `active`) + `playerNotes` (`contact`, `notes`) |
| — | **Un grupo** con todos los jugadores (D23) |
| `campaigns` | `campaigns` + `gameId` + **una aventura por partida** (mismo nombre; origen "publicada"; duración "campaña") + `groupId` + `masterId` + `memberIds` |
| `campaigns.frequency`, `defaultStart` | `frequencyDays`, `defaultStartTime` |
| Objetivo de horas de la partida | `plannedHours` de **su aventura** (D40). La duración prevista por sesión y el horario previsto de las sesiones no se migran |
| Master de las partidas | Su jugador con `isMaster: true` (D41) |
| `campaigns.status` (`activa`, `en pausa`, `terminada`) | `active`, `paused`, `finished` |
| `sessions` | `sessions` + `memberIds`; `breakMin` → `breakMinutes`; estados `jugada/planificada/cancelada` → `played/planned/cancelled` |
| Correos autorizados en las reglas | `users`: admin (tú) y master |

Los identificadores se conservan siempre que se pueda, para que los enlaces entre datos no cambien.

## Datos de la migración (resuelto)

Master de las partidas existentes, nombre del grupo inicial y correos de admin y master: decididos el
2026-12-02 y guardados en `scripts/migration/entrada/configuracion.json` (ignorado por git, D25).
Si el master no existe como jugador, la migración lo crea.
