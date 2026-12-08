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

1. En la web anterior, botón **Copia de seguridad**; el archivo se deja en `scripts/migration/entrada/`.
2. `node scripts/migration/convertir.mjs` (usa el `.json` más reciente de `entrada/`; o se le pasa la ruta).
   Genera `scripts/migration/salida/copia-migracion-AAAA-MM-DD.json` en el **formato de copia de la app
   nueva** y muestra los totales por colección y las sesiones jugadas y horas de cada partida, para
   compararlos con la web anterior. Con `--ensayo` funciona sin copia (solo el juego y los layouts).
3. En la web nueva, el admin va a **Ajustes › Copia de seguridad › Importar copia…** (con su propia sesión:
   sin claves de servicio ni secretos). Con **Vaciar la web antes de importar** se borra todo salvo los
   usuarios, las listas de Ajustes y los jugadores marcados (por defecto, los que tienen usuario y los
   masters). Los jugadores de la copia que se llaman igual que uno que queda se unen con él (así el master
   no se duplica). Las imágenes se comprimen a JPEG al importar (las plantillas antiguas eran PNG de varios MB).
4. Se comprueban los totales (fichas, partidas, sesiones, horas) frente a la web anterior, en «Datos».

Se puede ensayar todas las veces que haga falta: importar otra vez con «vaciar» deja la web igual.

### Formato de la copia

```json
{ "app": "gestor-partidas-rol", "version": 2, "createdAt": "…", "source": "migración",
  "data": { "<colección>": { "<id>": { …documento sin id… } } } }
```

Al importar, lo de la copia sustituye a lo que tenga el mismo id. Los usuarios nunca se sustituyen (solo se
añaden los que faltan) y los ajustes (`config`) no se importan. Las copias antiguas se ponen al día al leerlas
(`upgradeData`): sin duración ni origen en las aventuras y con los jugadores de sesión dentro de su partida (D64, D68).

## Correspondencias

| Antes | Después |
|---|---|
| Catálogo de campos (`CATALOG`, `TABLES`) | **Juego** del proyecto anterior (nombre, nombre corto y color en `configuracion.json` › `juego`) con sus `fields`, todos sin editar por el jugador al principio. Las claves **sin puntos** (`might.pool` → `might-pool`): el punto separa rutas al guardar. Las mismas claves en los layouts y en `values` |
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
| `campaigns` | `campaigns` + `gameId` + **una aventura independiente por partida** (mismo nombre) + `groupId` + `masterId` + `memberIds` |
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
