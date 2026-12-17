# Conectar TENAX Indoor con Garmin y Strava

Todo es gratis salvo Strava, que exige suscripción de pago. Se hace una sola vez y se tarda unos 15 minutos.
Tus claves se pegan solo en Cloudflare. No van en la web ni en GitHub.

## 1. Clave personal de Garmin (gratis)
1. Entra en https://connect.garmin.com/app/settings/personalApiToken
2. Pulsa **Crear clave**, acepta las condiciones y elige la caducidad. Un año es lo más cómodo.
3. Copia la clave y guárdala un momento. Solo se muestra una vez.

## 2. App de Strava (requiere Strava de pago)
1. Entra en https://www.strava.com/settings/api
2. Rellena el formulario:
   - Nombre de la aplicación: `TENAX Indoor`
   - Categoría: `Training`
   - Sitio web: `https://blackbirdgamer.github.io/rodillo3d/`
   - **Dominio de devolución de llamada de autorización**: `blackbirdgamer.github.io`
3. Guarda los cambios. Apunta el **ID de cliente** (un número) y el **Secreto de cliente**.

## 3. Puente en Cloudflare (gratis)
1. Crea una cuenta en https://dash.cloudflare.com/sign-up
2. Ve a **Workers y Pages › Crear › Worker** (empieza con "Hello World").
3. Llámalo `tenax` y pulsa **Desplegar**.
4. Pulsa **Editar código**. Borra todo lo que haya y pega el contenido completo de `tenax-worker.js`, que está en esta carpeta.
5. Pulsa **Desplegar**.
6. En el Worker ve a **Configuración › Variables y secretos**. Añade estos cinco como tipo **Secreto**:

   | Nombre | Valor |
   |---|---|
   | `GARMIN_API_KEY` | la clave del paso 1 |
   | `STRAVA_CLIENT_ID` | el ID de cliente del paso 2 |
   | `STRAVA_CLIENT_SECRET` | el secreto de cliente del paso 2 |
   | `APP_KEY` | una contraseña larga que inventes tú, por ejemplo de 20 letras y números |
   | `ALLOWED_ORIGIN` | `https://blackbirdgamer.github.io` |

7. Copia la dirección del Worker. Se parece a `https://tenax.TU-USUARIO.workers.dev`.

## 4. En la app (en cada dispositivo: PC, iPad, móvil)
1. Ve a **Configuración › Conexiones**.
2. Pega la dirección del puente y tu `APP_KEY`.
3. Pulsa **Probar conexión**. Debe decir "Garmin: listo · Strava: listo".
4. Pulsa **Conectar con Strava** y acepta los permisos. Deja marcado el de subir actividades.
5. En **Datos personales** pulsa **Traer salidas de Garmin**.

Para Garmin no hace falta conectar nada más. Al terminar cada sesión de rodillo aparece el botón **Subir a Strava** (o marca *Subir a Strava automáticamente* en Conexiones).

**Llevar las sesiones a Garmin Connect:** Garmin no deja que ninguna app suba actividades por ti con la clave personal (solo lectura). Al terminar pulsa **Subir a Garmin Connect**: se descarga el archivo FIT y se abre la página de importar de Garmin, donde lo arrastras. Si tienes Strava conectado a Garmin, no hace falta: no se cruzan en ese sentido, Strava no envía actividades a Garmin.

## Cuando caduque la clave de Garmin
Garmin avisa por correo una semana antes. Crea otra clave (paso 1) y cámbiala en Cloudflare, en `GARMIN_API_KEY`.
