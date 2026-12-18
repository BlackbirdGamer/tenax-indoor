# TENAX · campo de datos para Garmin (gratis)

**Solo TENAX Live** (decisión del CEO, 18-dic, para ahorrar recursos): todo lo demás (vatios, zonas, km, llegada, perfil, ClimbPro…) lo ponen los campos de Garmin. Este campo es un recuadro pequeño que puedes poner en cualquier hueco de tu pantalla de datos:

1. **Manda al directo** pulso, potencia, cadencia y distancia. También su posición GPS, pero en Edge 530 / Fenix 6 solo **cada 5 minutos** (límite de Garmin): por eso la posición del mapa la da **Traccar en el móvil**, y la del Garmin solo se usa de **reserva** si Traccar lleva más de 5 min sin enviar.
2. **Estado real del directo**: «● EN DIRECTO (N)» con cuánta gente te ve (y `+N` si hay mensajes esperando), o por qué no lo estás: PON TU CODIGO, SIN GPS TODAVIA, CONECTANDO, SIN CONEXION, CODIGO MAL, ERROR. En Edge 530 / Fenix 6 el número de espectadores y los mensajes también llegan cada 5 min (con cada envío).
3. **Ánimos de quien te sigue**, con su nombre delante («LAURA: ¡ÁNIMO!», agrupados «LAURA +2: ¡ÁNIMO!»): el recuadro se pone naranja 6 s por mensaje y salen siempre al llegar. Aviso como mucho una vez por minuto: pitido en los Edge (no vibran) y vibración en relojes, respetando si los tienes apagados.

La letra se adapta al tamaño del hueco. Pesa unos 13 KB (antes 27 KB).

## Cada cuánto habla con TENAX Live
- **Connect IQ 5 o más** (Edge 540/840/1040/1050, Fenix 7/8, Forerunner 265/965, Venu 3…): cada 15 s.
- **Anteriores** (Edge 530/830/1030, Fenix 6, Forerunner 245/745/945/255/955): cada 5 minutos, en segundo plano. Es lo que Garmin permite a un campo de datos en esos aparatos. Siempre a través de la app Garmin Connect del móvil (Bluetooth).

## Compilar y probar (en el PC)
**Atajo (Windows):** con el SDK Manager instalado y Edge 530 + Fenix 6 Pro descargados, abre PowerShell y pega:
`irm https://raw.githubusercontent.com/BlackbirdGamer/tenax-indoor/main/garmin/tenax-campo/compilar.ps1 | iex`
Baja el código, instala Java si falta, crea la clave en Documentos\TENAX-clave-garmin (¡haz copia!), compila y abre el simulador. Para la tienda: `$env:TENAX_TIENDA='1'` antes del comando. Texto e icono de la tienda en `tienda/`.

1. Instala el SDK de Connect IQ (SDK Manager) y, desde él, los dispositivos: Edge 530, Fenix 6 Pro y los que quieras.
2. Clave de desarrollador (una vez): en VS Code con la extensión Monkey C, «Monkey C: Generate a Developer Key».
3. Probar en el simulador:
   `monkeyc -f monkey.jungle -d edge530 -o tenax.prg -y developer_key.der` y luego `connectiq` + `monkeydo tenax.prg edge530`.
4. Probar en tu Edge: copia `tenax.prg` a `GARMIN/APPS/` con el cable USB.

## Publicar gratis en la tienda Connect IQ
1. Paquete para la tienda: `monkeyc -f monkey.jungle -e -r -o TENAX.iq -y developer_key.der` (o «Monkey C: Export Project»).
2. Entra en https://apps.garmin.com/developer con tu cuenta de desarrollador de Garmin → «Upload an App» → sube `TENAX.iq`.
3. Precio: gratis. Pon capturas del simulador, descripción y el icono. Garmin lo revisa (suele tardar unos días).
4. **Guarda bien `developer_key.der`**: sin ella no se pueden publicar actualizaciones.

## Montaje recomendado (Sergio, 18-dic)
- **Móvil en el maillot con Traccar** → posición principal (cada ~3 s, mapa fluido).
- **Campo TENAX en el Garmin**, con el código del mismo canal → mensajes, espectadores, pulso, potencia, cadencia.
- Si Traccar calla más de 5 min, el puente usa la posición del Garmin (cada 5 min en 530/Fenix 6). En cuanto Traccar vuelve, manda él.

## Ajustes del campo (desde Garmin Connect en el móvil)
- **Código de TENAX Live**: 8 letras que salen en TENAX › Live › «Mensajes y datos en tu Garmin». Se escribe una vez (da igual mayúsculas, espacios o guion). Sigue valiendo el enlace largo de antes. El puente traduce el código a tu canal (`/live/g/<código>`).

## Cómo viajan los datos (puentes)
`Reloj/Edge → Bluetooth → app Garmin Connect del móvil → Internet → puente TENAX (Cloudflare) → TENAX Live`, y la respuesta (mensajes, subida, perfil, km que faltan) vuelve por el mismo camino.
- **Solo el campo TENAX**: posición del GPS del reloj cada 15 s en aparatos con Connect IQ 5+; en Edge 530/830/1030 y Fenix 6 solo cada 5 min (el mapa avanza a saltos: no sirve como directo fluido).
- **Recomendado en Edge 530 / Fenix 6: Traccar en el móvil + campo TENAX, en el mismo canal.** Traccar manda la posición cada pocos segundos (mapa fluido) y el campo manda pulso, potencia y cadencia y recoge los mensajes. El puente los une en un solo directo.
- **Solo Traccar**: posición sí, pero sin mensajes en el reloj.
- Hace falta el móvil con datos y la app Garmin Connect abierta o en segundo plano (en iPhone, si el sistema la cierra, no llegan los envíos del reloj).
