# 4 · Usuarios, roles y permisos

## Cómo se entra

- **Login con Google** (como ahora). En la consola de Firebase solo se activa el proveedor de Google y se
  autorizan los dominios de la web. **No se escriben correos en ningún sitio de Firebase.**
- Quién tiene acceso y con qué rol se decide en la colección `users`, **desde la propia web** (pantalla
  *Usuarios*, admin y masters; también «Dar acceso» en la página de un jugador sin usuario): se añade el correo, se elige el rol y, si es jugador, a qué jugador corresponde (obligatorio). Con el rol master, el jugador vinculado (opcional) se elige entre los marcados «Es master» en Jugadores.
- En la práctica el **master es como un admin** (y además dirige y puede jugar); el **admin** queda para desarrollo y soporte (D59).
- Alguien que entra con Google y no está dado de alta ve "Tu cuenta no tiene acceso. Pide a tu master que te dé de alta"
  y no puede leer nada.
- El primer admin se crea en la puesta en marcha (script de migración). A partir de ahí, todo desde la web.

## Qué puede hacer cada rol

| | Admin | Master | Jugador |
|---|---|---|---|
| Usuarios y roles | ✅ | ✅ masters y jugadores (no admins, no a sí mismo) | ❌ |
| Juegos, campos, layouts, estilos | ✅ | ✅ | ❌ (solo ve los layouts para ver sus fichas) |
| Aventuras y campañas (sección Aventuras), grupos, jugadores | ✅ | ✅ | ❌ (ve los nombres de los jugadores de sus partidas y la campaña de sus aventuras) |
| Contacto de jugadores (correo y teléfono) | ✅ | ✅ | ✏️ solo el suyo |
| **Datos privados de master**: notas de jugadores, fichas, aventuras y sesiones (también por personaje); enlaces de aventuras; media y comentarios de las valoraciones | 🔒 solo si un master lo permite en Ajustes | ✅ | ❌ (ni los ve; sí su propio comentario) |
| Valorar una partida (nota anónima y comentario) | ❌ | ❌ | ✏️ las terminadas en las que ha jugado alguna sesión (D67) |
| Apuntes históricos por personaje | ✅ | ✅ | 👁️ los de sus partidas |
| Partidas y sesiones (con su resumen, fotos e historia) | ✅ | ✅ | 👁️ solo las suyas, sin editar (la sesión, en solo lectura) |
| Fichas | ✅ | ✅ | 👁️ solo las suyas; edita retrato y campos `playerEditable` |
| Estadísticas | ✅ todas | ✅ todas | Las de sus partidas |
| Copia de seguridad e importación | ✅ (sin datos de master si no tiene acceso) | ✅ | ❌ |
| Ajustes: permiso de los admin para los datos de master | ⬇️ solo lo puede quitar | ✅ | ❌ |

**Datos privados de master (D58, D66)**: los leen y escriben los masters; los admin, solo si un master activa
«Los admin pueden ver los datos de master» en **Ajustes** (`config/privacy`; un admin solo lo puede quitar). Es una protección frente a mirar sin querer:
el admin crea usuarios (podría darse otro con rol master) y el dueño del proyecto Firebase ve todo en la consola.

Decisión actual: el master edita **todo** (no solo sus partidas). Si algún día hace falta, se puede limitar
a las partidas donde `masterId` es su jugador.

**Interfaz del jugador** (fase 8): menú con Inicio, Partidas, Fichas y Datos. Inicio con sus próximas sesiones,
sus cifras (sesiones, horas, asistencia, fichas), sus fichas y sus partidas activas. En una partida ve las sesiones,
a los demás jugadores con el nombre de su personaje (copia guardada en la partida, sin acceso a sus fichas) y las
estadísticas; no puede crear ni editar nada. «Datos» son sus estadísticas (sesiones en las que estaba convocado),
sin filtros de grupo ni master. Los enlaces a secciones de admin/master se muestran como texto.
El nombre que se ve arriba es el del jugador vinculado a la cuenta (si no tiene, el de la cuenta de Google).

## Dónde se hace cumplir

En las **reglas de Firestore**, no solo en la web: aunque alguien manipule la web, la base de datos rechaza
lo que no le toca. Las reglas reales están en `firebase/firestore.rules` y se prueban con `npm run test:rules` (emulador local,
42 casos: accesos denegados, cada rol, campos editables, datos privados…). Esquema:

```
user()        = get(/users/{correo del token, en minúsculas}), si existe, está activo y el correo está verificado
isStaff()     = user().role in ['admin', 'master']
isPlayerOf(p) = user().role == 'player' && user().playerId == p

characters/{id}
  read:   isStaff() || isPlayerOf(resource.playerId)
  update: isStaff()
          || isPlayerOf(resource.playerId)
             && solo cambian `values`, `name` (y updatedAt/updatedBy)
             && las claves cambiadas de `values` ⊆ campos playerEditable de get(/games/{gameId}).playerEditableKeys
             && `name` (copia del nombre) solo si el campo nombre del juego (nameFieldKey) es editable por el jugador
seesMasterData()      = role == 'master' || (role == 'admin' && get(/config/privacy).adminMasterData == true)

portraits/{id}        read/write: isStaff() || dueño de la ficha
characterNotes, playerNotes, adventureNotes, sessionNotes
                      read/create/update: seesMasterData()                    · delete: isStaff()
campaigns/{id}        read: isStaff() || memberIds contiene user().playerId   · write: isStaff()
sessions/{id}         read: isStaff() || memberIds contiene user().playerId   · write: isStaff()
sessionImages/{id}    read: isStaff() || memberIds de get(/sessions/{sessionId}) contiene user().playerId
                      write: isStaff()   (el jugador las lee de una en una, por id)
players/{id}          read: cualquier usuario activo                          · write: isStaff()
playerContacts/{id}   read/write: isStaff() || el propio jugador (solo email y phone)
games, layouts, layoutImages, adventures, sagas, groups, config
                      read: cualquier usuario activo                          · write: isStaff()
                      config/privacy: lo crea o cambia un master; un admin solo lo pone a false (D66)
ratings/{partida}__{jugador}   read: solo ese jugador · write: ese jugador si canRate (partida terminada y él en
                      attendedIds), nota entera 0..10, y en el mismo lote ratingTotals cuadra (getAfter) · delete: isStaff()
ratingTotals/{partida} read: seesMasterData() · write: el jugador que vota (suma y número cuadran con su nota
                      antes/después) o seesMasterData() · delete: isStaff()
ratingComments/{partida}__{jugador}  read: seesMasterData() o ese jugador · write: seesMasterData() (marcar leído)
                      o ese jugador si canRate, con read == false · delete: isStaff()
users/{email}         read: el propio usuario o staff
                      admin: todo (no se cambia el rol a sí mismo)
                      master: crea/cambia/borra masters y jugadores (no a sí mismo); en un admin, solo quitar el
                      antiguo masterDataAccess (lo hace la puesta al día de D66)
```

Detalles técnicos que condicionan el modelo (ya recogidos en [03-modelo-datos.md](03-modelo-datos.md)):

- Firestore no oculta *parte* de un documento → lo privado va en documentos aparte (`characterNotes`, `playerNotes`).
- Las consultas de un jugador deben poder filtrarse por un campo del propio documento → `memberIds` en partidas y sesiones.
- Para comprobar campo a campo lo que cambia un jugador → `values` es un mapa plano.
