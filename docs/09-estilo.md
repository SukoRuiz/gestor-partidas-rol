# 9 · Estilo de la interfaz: «Cofre»

Elegido el 2026-12-02 entre las tres maquetas de [`../mockups/`](../mockups/index.html): **opción B**.
Referencia visual: `mockups/opcion-b-cofre.html`. Los valores exactos están en `src/ui/theme.css`.

## Carácter

Moderno, redondeado y algo desenfadado, como el icono del mimic. Oscuro, con los colores del icono:
azul noche de fondo, **oro** para lo importante y **rojo** para el peligro y lo secreto.

## Paleta

| Uso | Token | Color |
|---|---|---|
| Fondo de página | `--c-bg` | `#0b1526` |
| Barra de navegación | `--c-night` | `#070f1d` |
| Paneles / elevados | `--c-panel` / `--c-panel-2` | `#111f36` / `#16284a` |
| Bordes | `--c-border` | `#22375c` |
| Texto / secundario | `--c-text` / `--c-muted` | `#e8eef8` / `#8ea0bf` |
| Acción principal, selección, cifras destacadas | `--c-gold` | `#fbb003` |
| Peligro, borrar, solo master | `--c-red` | `#e7122a` |
| Positivo / estado activo | `--c-ok` | `#2fbf71` |
| Negativo | `--c-red-soft` | `#ff6b7d` |
| Avatares de jugador | `--c-wood` | `#593331` |

Cada **juego** tiene su propio color (campo `color` del juego): se usa en su chip y en el cuadro de sus
partidas. No sustituye al oro de la interfaz.

## Tipografía

- **Títulos**: Fredoka (500–700).
- **Texto**: Nunito Sans.
- Incluidas en la app (paquetes `@fontsource`), no desde Google: funciona sin depender de terceros (NAS).

## Estructura

- **Escritorio**: barra de iconos con etiqueta a la izquierda (84 px) con el mimic arriba; barra superior
  con el título de la sección, buscador y usuario; contenido en paneles sobre una rejilla de 12 columnas.
- **Móvil** (< 700 px): la barra de iconos pasa abajo, con las secciones principales; el resto se queda en un menú.
- **Pantallas grandes**: el contenido ocupa todo el ancho (sin límite fijo). Las listas pasan a varias columnas, los grupos de campos a dos, y la ficha muestra sus páginas una al lado de otra con las notas en una columna lateral (≥ 1600 px).
- Pestañas dentro de cada pantalla (p. ej. partida: *Sesiones · Jugadores y fichas · Estadísticas*).

## Componentes base

- **Panel**: fondo `--c-panel`, borde `--c-border`, radio 16 px.
- **Chip**: etiqueta redondeada (juego con su punto de color, estado, duración, origen).
- **KPI**: etiqueta en mayúsculas pequeñas + cifra grande en Fredoka (+ subtítulo en gris).
- **Barra de progreso**: oro sobre `--c-night`.
- **Botones**: principal en oro con texto noche; secundario en `--c-panel-2`; peligroso en rojo.
- **Lista con avatar**: cuadro redondeado con inicial o color + dos líneas de texto.
- **Bloque "solo master"**: borde rojo y fondo `--c-secret`, con candado.
- **Tablas**: cabecera en mayúsculas pequeñas grises, filas separadas por línea, números alineados a la derecha.

## La ficha

La hoja de la ficha **no** sigue este estilo: se ve con la plantilla de su juego y su estilo de Markdown
(juego / layout). La interfaz solo la enmarca.

## Pendiente (opcional, más adelante)

- Modo claro.
