# Conexión de TENAX Indoor con Strava y Garmin

TENAX tiene **un solo puente** (un Cloudflare Worker gratuito) para todos sus usuarios. Lo monta el dueño de la app **una vez**.
Después, cada usuario solo pulsa **Conectar con Strava**, entra con su cuenta y acepta. No crea claves, apps ni cuentas nuevas, y no paga nada.

## Lo que hace el dueño de la app (una sola vez, unos 15 minutos)

### 1. App de TENAX en Strava
Strava exige que la cuenta que crea la app tenga suscripción de pago (es su regla desde junio de 2026; los usuarios no la necesitan).
1. Entra en https://www.strava.com/settings/api con tu cuenta.
2. Rellena:
   - Nombre de la aplicación: `TENAX Indoor`
   - Categoría: `Training`
   - Sitio web: `https://blackbirdgamer.github.io/rodillo3d/`
   - **Dominio de devolución de llamada de autorización**: `blackbirdgamer.github.io`
   - Sube el logo de TENAX como icono.
3. Guarda. Apunta el **ID de cliente** y el **Secreto de cliente** (el secreto no lo pegues en ningún chat).
4. En esa misma página, sube la capacidad de 1 a **10 deportistas** (es automático, sin revisión).
5. Cuando quieras abrir la app a más de 10 personas, pide la **revisión** de Strava desde esa página. Con ella se llega hasta 9.999 usuarios. Strava no da plazos.

### 2. Puente en Cloudflare
1. Crea una cuenta gratis en https://dash.cloudflare.com/sign-up
2. **Workers y Pages › Crear › Worker**, llámalo `tenax` y pulsa **Desplegar**.
3. **Editar código**: borra todo, pega el contenido completo de `tenax-worker.js` y pulsa **Desplegar**.
4. **Configuración › Variables y secretos**, añade como tipo **Secreto**:

   | Nombre | Valor |
   |---|---|
   | `STRAVA_CLIENT_ID` | el ID de cliente del paso 1 |
   | `STRAVA_CLIENT_SECRET` | el secreto de cliente del paso 1 |

5. Copia la dirección del Worker (algo como `https://tenax.TU-USUARIO.workers.dev`). **No es secreta**: se escribe dentro de la app (`js/connect.js`, `TENAX_BRIDGE`) y a partir de ahí el botón funciona para todo el mundo.

### 3. Garmin (solicitud)
Garmin no deja a ninguna app subir actividades a Garmin Connect. Para **leer** las salidas de cada usuario con un botón hay que pedir el acceso **Starter** (gratis hasta unos 1.000 usuarios) en
https://developerportal.garmin.com/developer-programs/connect-developer-api
Mientras Garmin no lo apruebe, los usuarios llevan sus sesiones a Garmin con el botón **Subir a Garmin Connect** (descarga el FIT y abre la página de importar de Garmin).

## Opcional: tu propia cuenta de Garmin (solo para ti)
Con la clave personal de Garmin puedes traer tus salidas, FC y VO2 máx a tu TENAX. Esa clave lee solo tu cuenta; no sirve para otros usuarios.
1. Crea la clave en https://connect.garmin.com/app/settings/personalApiToken (elige 1 año). Solo se muestra una vez.
2. Añade en el Worker los secretos `GARMIN_API_KEY` (la clave) y `APP_KEY` (una contraseña larga que inventes).
3. En TENAX: **Configuración › Conexiones › Avanzado**, escribe tu `APP_KEY` y pulsa **Probar conexión**. En *Datos personales* aparecerá **Traer salidas de Garmin**.
