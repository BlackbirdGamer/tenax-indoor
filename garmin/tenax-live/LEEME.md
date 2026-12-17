# TENAX Live para Garmin (campo de datos Connect IQ)

Manda tu posición, altitud, distancia, tiempo, pulso, potencia y cadencia al canal de TENAX Live cada 5 segundos
mientras grabas una actividad. Va por Bluetooth a la app Garmin Connect del móvil, que hace de puente a internet.

- Equipos: los que tienen **Connect IQ 5.0 o superior** (Edge 540/840/1040/1050/Explore 2, Fenix 7 y 8, Epix Pro, Forerunner 265/965, Venu 3…).
  Los anteriores (por ejemplo Fenix 6) no dejan a un campo de datos usar internet en primer plano.
- Pantalla propia que se adapta al hueco que le des en la página de datos:
  - **hueco pequeño**: punto rojo + `EN DIRECTO - 3 te ven` (o `PON TU ENLACE`, `LISTO`, `SIN GPS`, `ENLACE MAL`, `SIN CONEXION`);
  - **hueco mediano**: además velocidad **media**, **vatios** y **pulso** (y **km que quedan** si es una carrera de TENAX Live);
  - **media pantalla o pantalla entera**: además el **dibujo del recorrido** que llevas (línea naranja, norte arriba, punto verde = dónde estás).
- No puede enseñar el mapa de satélite (ortofoto): Garmin no deja a los campos de datos usar su mapa (`MapView`) y traer imágenes
  por el móvil cada pocos segundos no cabe en su memoria ni en el Bluetooth. Para ver el mapa, pon el campo en la página de mapa del Edge.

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

## Publicar en la tienda Connect IQ (para que se instale con un toque)
1. Entra con tu cuenta Garmin en https://apps.garmin.com/developer (es gratis; solo pagan las apps de pago).
2. Exporta el paquete: en VS Code, «Monkey C: Export Project» (genera `TenaxLive.iq` con todos los equipos del manifest).
3. Súbelo en https://apps.garmin.com/en-US/developer/upload. Después añade:
   - **Nombre**: TENAX Live · **Tipo**: campo de datos · **Categoría**: ciclismo.
   - **Descripción** (copiar y pegar):
     > Comparte tu salida, carrera o evento en directo en TENAX Live. Tu familia y amigos te siguen desde el móvil en
     > un mapa 3D con tu velocidad, vatios, pulso y, en carrera, cuánto te queda. En el campo ves si estás en directo,
     > cuántas personas te siguen, tu media, vatios y pulso, y el dibujo de tu recorrido. Necesita el enlace gratuito de
     > tu canal (TENAX › Configuración › Directos) y la app Garmin Connect en el móvil.
   - **Capturas**: 3 o 4 del simulador (hueco pequeño, mediano y pantalla entera).
   - **Política de privacidad**: la posición solo se envía a tu canal mientras grabas la actividad.
4. Garmin lo revisa antes de que salga en la tienda (dice hasta 3 días; a finales de 2026 está tardando hasta 2 semanas).
5. Cuando lo aprueben, el enlace de la tienda se pone en TENAX › Configuración › Directos › Garmin.
