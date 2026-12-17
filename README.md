# TENAX Indoor

App web para pedalear rutas GPX reales en un rodillo inteligente viendo el terreno real en 3D.

## Cómo arrancarla en el PC

1. Doble clic en `start.bat` (necesita Python, ya instalado en este PC).
2. Se abre `http://localhost:8642/` en el navegador. Usa **Chrome o Edge** (Bluetooth).

## Qué hace

- Rutas: GPX propio o rutas de ejemplo (`samples/`). Si el GPX no trae altitud, la pide a Open-Meteo.
- Física: calcula la velocidad a partir de los vatios, la pendiente, el peso y el aire.
- Rodillo: Bluetooth FTMS (Zycle ZPro y la mayoría de rodillos actuales). Envía la pendiente al rodillo
  (modo simulación FTMS). Si el rodillo solo emite potencia (Cycling Power), funciona en lectura.
- Pulso: cualquier banda o reloj que emita FC por Bluetooth estándar (Garmin con «Emitir FC»).
- Sin rodillo: modo simulación con deslizador de vatios (o flechas ↑/↓ del teclado).
- 3D: CesiumJS. Con clave de Google Maps Platform, terreno fotorrealista (Google Photorealistic 3D Tiles).
  Sin clave, relieve de Cesium + foto de satélite de Esri.
- HUD: velocidad, potencia con zona y W/kg, distancia, ascenso, tiempo, km restantes, potencia 3 s,
  medias, NP, IF, TSS, FC, cadencia, kcal, pendiente, perfil de los próximos 2 km, perfil completo
  con subidas, minimapa.
- Clima: tiempo real en la posición de la ruta (Open-Meteo, sin clave), cambiante o elegido a mano (despejado, nubes, niebla, lluvia, tormenta, nieve) y hora del día con el sol real. En cartoon y realista.
- Al terminar: resumen y descarga en TCX (Strava, Garmin Connect).
- TENAX Live: directo opcional (desactivado por defecto) para que otros vean el entrenamiento desde el móvil en `directo/`.
- Carrera o evento (v0.9.54, `js/race.js`): nombre, evento, dorsal, salida y track; el puente sitúa cada posición sobre el track y `directo/` enseña km restantes, pendiente, desnivel por subir, próxima subida y llegada estimada. Demo: `directo/?c=demo-carrera`.
  Solo se envían datos (posición en la ruta, vatios, pulso, cadencia, velocidad) por el puente `worker/` (Durable Object, plan gratuito).
  También en exterior con el GPS del móvil (`js/outdoor.js`); el canal distingue TENAX Indoor y Exterior.

## Atajos

↑/↓ vatios en simulación · +/- zoom · espacio pausa.

## Estructura

- `index.html`, `css/style.css`
- `js/app.js` bucle principal y pantalla de inicio
- `js/gpx.js` lectura de GPX, perfil, pendiente y subidas
- `js/physics.js` modelo de potencia a velocidad
- `js/ble.js` Bluetooth: FTMS, Cycling Power, Heart Rate
- `js/scene.js` vista 3D (Cesium)
- `js/hud.js` HUD y gráficos
- `js/metrics.js` estadísticas
- `js/tcx.js` exportación

## Limitaciones conocidas

- iPad/iPhone: Safari no tiene Web Bluetooth; usar el navegador Bluefy, y la app tiene que estar
  publicada en una dirección HTTPS (no vale la IP del PC).
- Las teselas de Google no se pueden guardar para uso sin conexión.

Web: https://blackbirdgamer.github.io/tenax-indoor/
