# TENAX · campo de datos para Garmin (gratis)

Campo de datos de Connect IQ con el estilo de TENAX. Enseña:

1. **Franja TENAX**: punto rojo si estás en TENAX Live, cuánta gente te ve y `+N` si hay mensajes esperando.
2. **Vatios (3 s) y zona** por colores, con barra y tu FTP marcado (el FTP se pone en los ajustes del campo).
3. **Vuelta o bloque**: número, tiempo y vatios medios. (Garmin no deja a un campo de datos leer el objetivo de cada paso del entreno; por eso enseñamos el bloque y sus vatios.)
4. **Lo que falta**: km hasta meta (track de la carrera en TENAX Live, o el recorrido que sigues en el aparato) y hora de llegada a tu ritmo.
5. **Próxima subida** (del track de la carrera): a cuánto empieza, cuánto mide y su pendiente.
6. **Pulso y cadencia** de tus sensores.

No enseña puesto ni rivales: no tenemos la clasificación oficial ni los dorsales de los demás.
7. **Perfil de los próximos 10 km** (o el dibujo de tu recorrido).
8. **Mensajes de quien te sigue** («¡Ánimo!», «¡Suerte!», «¡Qué animal!»…): se agrupan (×3), salen de uno en uno 6 s, avisa como mucho una vez por minuto (vibración en relojes, pitido corto en los Edge, que no vibran; respeta si tienes tonos o vibración apagados) y, si vas en zona 5 o más o estás subiendo, esperan.

Según el hueco de pantalla se ve la versión pequeña (zona + vatios), mediana o completa.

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

## Recuadros a tu gusto
En los ajustes del campo eliges 1 dato grande (por defecto, vatios de 3 s con su zona) y hasta 6 recuadros pequeños (en reloj redondo caben 2 a 4 según la letra del reloj: el campo reparte el alto para que el perfil siempre quepa) para que el perfil no quede pequeño: km que quedan, hora de llegada, km hechos, tiempo, velocidad, velocidad media, pulso, cadencia, pendiente, desnivel acumulado, tiempo de la vuelta o bloque, vatios de la vuelta, vatios medios o altitud. «Nada» deja el hueco libre y el perfil crece.

## Ajustes del campo (desde Garmin Connect en el móvil)
- **Enlace de tu canal**: cópialo de TENAX › Live (el mismo que usa el campo TENAX Live).
- **Tu FTP**.
- **Dato grande** y **Recuadro 1 a 6**: qué dato va en cada uno.

## Cómo viajan los datos (puentes)
`Reloj/Edge → Bluetooth → app Garmin Connect del móvil → Internet → puente TENAX (Cloudflare) → TENAX Live`, y la respuesta (mensajes, subida, perfil, km que faltan) vuelve por el mismo camino.
- **Solo el campo TENAX**: posición del GPS del reloj. Cada 15 s en aparatos con Connect IQ 5+, cada 5 min en Edge 530/830/1030 y Fenix 6.
- **Recomendado en Edge 530 / Fenix 6: Traccar en el móvil + campo TENAX, con el mismo enlace del canal.** Traccar manda la posición cada pocos segundos (mapa fluido) y el campo manda pulso, potencia y cadencia y recoge los mensajes. El puente los une en un solo directo.
- **Solo Traccar**: posición sí, pero sin mensajes en el reloj.
- Hace falta el móvil con datos y la app Garmin Connect abierta o en segundo plano (en iPhone, si el sistema la cierra, no llegan los envíos del reloj).
