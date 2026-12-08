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
| **Juego** | Un juego de rol. Cada edición distinta sería otro juego. Define los **campos** de sus fichas y su **estilo de texto** por defecto. | La Llamada de Cthulhu, Vampiro |
| **Campo** | Un dato de la ficha de un juego, con su tipo. Se definen desde la web, sin código. | Nombre, Vigor (reserva), Tabla de habilidades |
| **Layout** | Un diseño de hoja de un juego: imágenes de sus páginas y dónde va cada campo (zonas). Solo vale para su juego. | "Oficial en inglés", "Periódico A3" |
| **Zona** | Rectángulo de un layout donde se dibuja un campo. Puede ser **no imprimible**. | |
| **Aventura** | La unidad jugable de un juego: se juega en una partida, en sesiones. Es **independiente** o parte de una **campaña**. Tiene sus horas previstas. | "La Cripta Hundida" |
| **Campaña** | Una historia larga de un juego hecha de varias aventuras en orden, con sus horas estimadas en total. Puede agrupar sus aventuras en **arcos narrativos** (solo dentro de esa campaña). Varios grupos pueden jugarla. | "Los Harapos del Rey" (~150 h, en libros y capítulos) |
| **Jugador** | Una persona del entorno de juego. Puede jugar en unas partidas y dirigir otras. | |
| **Grupo** | Un grupo de jugadores (normalmente de amigos). Un jugador puede estar en varios grupos. | "Los del jueves" |
| **Partida** | Una aventura jugada por un grupo: juego + aventura + grupo + master + jugadores (del grupo o de fuera) con su personaje + layout. | |
| **Sesión** | Un día de juego de una partida: fecha, horario de juego, asistencia (solo jugadores de la partida), resumen, apuntes por personaje, fotos y notas de master. | |
| **Ficha** | Un personaje de un juego, con los valores de sus campos, su retrato y su estado (activa, muerta, retirada). Puede tener jugador o estar sin asignar. Puede participar en varias partidas. | |
| **Usuario** | Una cuenta de Google con acceso a la web y un **rol**: admin, master o jugador. | |

## Funcionalidades (alcance)

**Juegos**
- Alta de juegos, cada uno con su catálogo de campos (editor de campos, incluida la creación en bloque).
- Varios layouts por juego; estilo de texto (Markdown) por defecto del juego, que cada layout puede cambiar.
- Desde el juego: sus aventuras, partidas, fichas (incluidas las sin asignar, para asignarlas a jugadores) y estadísticas.

**Aventuras**
- Sección propia (admin y master): campañas con sus aventuras en orden (y arcos si los usa), horas que deben cuadrar con el total, avance de cada grupo y crear la partida de la siguiente aventura; aventuras independientes. También en cada juego.

**Grupos y jugadores**
- Grupos con sus jugadores; un jugador puede estar en varios.
- Al crear una partida se elige el grupo y se marcan jugadores del grupo; se pueden añadir jugadores de otros grupos.

**Partidas y sesiones**
- Todo lo que ya existe: estado, fechas, periodicidad, avance y ritmo (frente a las horas previstas de la aventura), sesiones con horario de juego, pausas y asistencia.
- Sesión en su propia pantalla (se guarda sola) con apuntes por personaje; valoración de las partidas terminadas por sus jugadores (nota anónima y comentario para el master).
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
