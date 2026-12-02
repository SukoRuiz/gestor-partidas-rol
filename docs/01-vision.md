# 1 · Visión y glosario

## Qué es

**Gestor de Partidas de Rol** es una web para que uno o varios masters lleven sus partidas de rol de mesa:
qué juegos y aventuras tienen, con qué grupos de jugadores juegan, cuándo y cuánto juegan, y las fichas
de los personajes (para verlas, rellenarlas e imprimirlas sobre la plantilla de cada juego).

Las fichas **se crean en papel**, como siempre. La web sirve para pasar esos datos a la versión digital,
mantenerlos al día, verlos con la plantilla del juego e imprimirlos.

Solo en español.

## Glosario

| Término | Qué es | Ejemplo |
|---|---|---|
| **Juego** | Un juego de rol. Cada edición distinta sería otro juego. Define los **campos** de sus fichas y su **estilo de texto** por defecto. | Old Gods of Appalachia, La Llamada de Cthulhu |
| **Campo** | Un dato de la ficha de un juego, con su tipo. Se definen desde la web, sin código. | Nombre, Vigor (reserva), Tabla de habilidades |
| **Layout** | Un diseño de hoja de un juego: imágenes de sus páginas y dónde va cada campo (zonas). Solo vale para su juego. | "Oficial en inglés", "Periódico A3" |
| **Zona** | Rectángulo de un layout donde se dibuja un campo. Puede ser **no imprimible**. | |
| **Aventura** | Una aventura de un juego, con **duración** (one-shot, corta, campaña, sandbox…) y **origen** (publicada, homebrew…). La segunda parte de una aventura es otra aventura. | "Las Cinco Muertes" |
| **Jugador** | Una persona del entorno de juego. Puede jugar en unas partidas y dirigir otras. | |
| **Grupo** | Un grupo de jugadores (normalmente de amigos). Un jugador puede estar en varios grupos. | "Los del jueves" |
| **Partida** | Una aventura jugada por un grupo: juego + aventura + grupo + master + jugadores (del grupo o de fuera) con su personaje + layout. | |
| **Sesión** | Un día de juego de una partida: fecha, horario previsto y real, asistencia, notas. | |
| **Ficha** | Un personaje de un juego, con los valores de sus campos, su retrato y su estado (activa, muerta, retirada). Puede tener jugador o estar sin asignar. Puede participar en varias partidas. | |
| **Usuario** | Una cuenta de Google con acceso a la web y un **rol**: admin, master o jugador. | |

## Funcionalidades (alcance)

**Juegos**
- Alta de juegos, cada uno con su catálogo de campos (editor de campos, incluida la creación en bloque).
- Varios layouts por juego; estilo de texto (Markdown) por defecto del juego, que cada layout puede cambiar.
- Desde el juego: sus aventuras, partidas, fichas (incluidas las sin asignar, para asignarlas a jugadores) y estadísticas.

**Aventuras**
- Por juego, con duración y origen (listas editables; valores de inicio: one-shot, aventura corta, campaña, sandbox / publicada, homebrew).

**Grupos y jugadores**
- Grupos con sus jugadores; un jugador puede estar en varios.
- Al crear una partida se elige el grupo y se marcan jugadores del grupo; se pueden añadir jugadores de otros grupos.

**Partidas y sesiones**
- Todo lo que ya existe: estado, fechas, periodicidad, duración prevista, objetivo de horas, avance y ritmo, sesiones con horario real, pausas y asistencia.
- Nuevo: juego, aventura, grupo y master.

**Fichas y layouts**
- Todo lo que ya existe: rellenar sobre la plantilla, Markdown, retrato, imprimir / PDF dúplex / imagen, editor de layouts.
- Nuevo: zonas no imprimibles; estilos de Markdown (general y por elemento) con vista previa; estado de la ficha;
  notas "solo master" (no las ve el jugador).

**Estadísticas (dashboards)**
- Las de ahora, más filtros y vistas por juego, aventura, grupo y master.

**Usuarios**
- Login con Google. Roles admin / master / jugador. El jugador ve sus fichas, sus partidas y sesiones (sin editarlas)
  y solo modifica el retrato y los campos que el juego marque como editables por el jugador.

**Datos**
- Copia de seguridad completa e importación.
- Migración de todos los datos de la web anterior.
