# TENAX Live para Garmin (campo de datos Connect IQ)

Manda tu posición, altitud, distancia, tiempo, pulso, potencia y cadencia al canal de TENAX Live cada 5 segundos
mientras grabas una actividad. Va por Bluetooth a la app Garmin Connect del móvil, que hace de puente a internet.

- Equipos: los que tienen **Connect IQ 5.0 o superior** (Edge 540/840/1040/1050/Explore 2, Fenix 7 y 8, Epix Pro, Forerunner 265/965, Venu 3…).
  Los anteriores (por ejemplo Fenix 6) no dejan a un campo de datos usar internet en primer plano.
- En pantalla muestra el estado: `Pon tu enlace`, `Listo`, `EN DIRECTO 3` (3 personas viéndote), `Sin GPS`, `Enlace mal`, `Sin conexion`.

## Uso
1. En TENAX › Configuración › Directos, pulsa **Crear mi enlace para GPS y relojes** y cópialo.
2. Instala *TENAX Live* desde la tienda Connect IQ (o, mientras no esté publicado, cárgalo por cable: ver abajo).
3. En la app Garmin Connect del móvil: tu dispositivo › Actividades y aplicaciones › TENAX Live › Ajustes, pega el enlace.
4. En el reloj o Edge, añade el campo *TENAX Live* a una pantalla de datos de tu perfil de bici. Al pulsar ▶ empieza el directo.

## Compilar (una vez, en el PC)
1. Instala el **Connect IQ SDK Manager** de https://developer.garmin.com/connect-iq/sdk/ y, con él, el SDK más reciente y los equipos que quieras.
2. Genera una clave de desarrollador (VS Code con la extensión *Monkey C*: «Monkey C: Generate a Developer Key»).
3. Compila para tu equipo, por ejemplo: `monkeyc -f monkey.jungle -d edge1040 -o TenaxLive.prg -y developer_key`
4. Para probarlo sin publicar: conecta el equipo por USB y copia `TenaxLive.prg` a la carpeta `GARMIN/APPS`.
5. Para publicarlo para todos: `monkeyc -e -f monkey.jungle -o TenaxLive.iq -y developer_key` y súbelo en https://apps.garmin.com/developer (gratis; Garmin lo revisa).
