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
| Aventuras, grupos, jugadores | ✅ | ✅ | ❌ (ve los nombres de los jugadores de sus partidas) |
| Contacto de jugadores (correo y teléfono) | ✅ | ✅ | ✏️ solo el suyo |
| **Datos privados de master**: notas de jugadores, fichas, aventuras y sesiones; enlaces de aventuras | 🔒 solo si un master le da acceso | ✅ | ❌ (ni los ve) |
| Partidas y sesiones (con su resumen, fotos e historia) | ✅ | ✅ | 👁️ solo las suyas, sin editar |
| Fichas | ✅ | ✅ | 👁️ solo las suyas; edita retrato y campos `playerEditable` |
| Estadísticas | ✅ todas | ✅ todas | Las de sus partidas |
| Copia de seguridad e importación | ✅ (sin datos de master si no tiene acceso) | ✅ | ❌ |

**Datos privados de master (D58)**: los leen y escriben los masters; un admin, solo si un master le activa
«Datos de master» en Usuarios (el admin solo se lo puede quitar). Es una protección frente a mirar sin querer:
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
36 casos: accesos denegados, cada rol, campos editables, datos privados…). Esquema:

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
seesMasterData()      = role == 'master' || (role == 'admin' && masterDataAccess == true)

portraits/{id}        read/write: isStaff() || dueño de la ficha
characterNotes, playerNotes, adventureNotes, sessionNotes
                      read/create/update: seesMasterData()                    · delete: isStaff()
campaigns/{id}        read: isStaff() || memberIds contiene user().playerId   · write: isStaff()
sessions/{id}         read: isStaff() || memberIds contiene user().playerId   · write: isStaff()
sessionImages/{id}    read: isStaff() || memberIds de get(/sessions/{sessionId}) contiene user().playerId
                      write: isStaff()   (el jugador las lee de una en una, por id)
players/{id}          read: cualquier usuario activo                          · write: isStaff()
playerContacts/{id}   read/write: isStaff() || el propio jugador (solo email y phone)
games, layouts, layoutImages, adventures, groups, config
                      read: cualquier usuario activo                          · write: isStaff()
users/{email}         read: el propio usuario o staff
                      admin: todo (no se cambia el rol a sí mismo; masterDataAccess solo lo puede quitar)
                      master: crea/cambia/borra masters y jugadores (no a sí mismo); en un admin, solo masterDataAccess
```

Detalles técnicos que condicionan el modelo (ya recogidos en [03-modelo-datos.md](03-modelo-datos.md)):

- Firestore no oculta *parte* de un documento → lo privado va en documentos aparte (`characterNotes`, `playerNotes`).
- Las consultas de un jugador deben poder filtrarse por un campo del propio documento → `memberIds` en partidas y sesiones.
- Para comprobar campo a campo lo que cambia un jugador → `values` es un mapa plano.
