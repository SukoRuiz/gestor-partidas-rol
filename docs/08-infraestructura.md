# 8 · Infraestructura

## Cuentas

| Servicio | Cuenta |
|---|---|
| GitHub (repo y web) | Cuenta personal de GitHub **SukoRuiz**; los commits se firman con el correo de esa cuenta (configurado solo en este repo) |
| Firebase (proyecto nuevo) | La misma cuenta de Google que el Firebase del proyecto anterior (la del admin de la app) |

Los correos concretos no se escriben en el repo (D25).

Se hará en la **fase 2**. Aquí quedan los pasos para hacerlos cuando toque; Claude los guiará uno a uno.

## GitHub

1. Crear el repositorio `gestor-partidas-rol` (público, sin README ni licencia: se suben desde aquí).
2. Subir el proyecto (`git remote add origin …` + `git push -u origin main`).
3. *Settings → Pages → Source: **GitHub Actions*** (no "Deploy from a branch": la web se compila).
4. La web quedará en `https://sukoruiz.github.io/gestor-partidas-rol/`.

El proyecto anterior se **archiva** en GitHub (Settings → Archive) cuando el nuevo esté estable.

## Firebase

1. Consola de Firebase → *Crear proyecto* `gestor-partidas-rol` (si el id está cogido, una variante).
   Sin Google Analytics.
2. *Authentication* → *Sign-in method* → activar **Google**.
   *Settings → Authorized domains*: añadir `sukoruiz.github.io` (`localhost` ya viene).
3. *Firestore Database* → crear (modo producción, ubicación en Europa, p. ej. `eur3` o `europe-southwest1`).
4. *Configuración del proyecto* → *Tus apps* → añadir app web → copiar la configuración (no es secreta).
5. Reglas: pegar `firebase/firestore.rules` en *Firestore Database → Reglas → Publicar* (o, con la CLI
   de Firebase con sesión iniciada, `npm run deploy:rules`).
6. Primer admin: en *Firestore Database → Datos*, colección `users`, documento con id = correo del admin en
   minúsculas, campos `role` = `admin` (string) y `active` = `true` (boolean). El resto de usuarios, desde la app.

Plan gratuito (Spark): 1 GiB de datos, 50.000 lecturas y 20.000 escrituras al día. Suficiente.

## NAS (futuro)

Ver [05-arquitectura.md](05-arquitectura.md#futuro-nas-docker).
