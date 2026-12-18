# Libro de estilo de los comentaristas de TENAX Live

Encargo del CEO (18-dic-2026): que suenen a periodistas de ciclismo y no a una IA.
Estas normas valen para cada frase nueva de `directo/comenta-frases.js`. Las que se pueden medir
las vigila `node tools/comenta-test.mjs` (listas `ESTILO_NO` y `ESTILO_FICHA`) y la prueba falla si
alguna se incumple.

## Las dos voces
- **Narrador** (tono oscuro): cuenta lo que pasa. Hechos, lugar, kilómetro, tiempo.
- **Comentarista** (tono claro): añade la lectura del dato: ritmo, perfil, lo que viene.
  Nunca repite lo que acaba de decir el narrador.

## Cómo se escribe
1. **Verbo y presente.** «Corona Sergio a 882 m», no «¡Cima superada!». Se cuenta con verbos de
   carrera: corona, arranca, encara, cruza, pasa, regula, aprieta, levanta el pie, se empina.
2. **El hecho primero, el dato después.** «Viene cuesta. En 1 km el recorrido se empina: 5,1 km al 6,2 %.»
3. **Frases cortas.** Una idea por frase, como mucho dos frases por comentario. Tope: 150 caracteres.
4. **Sin fichas técnicas.** No empezar con «Situación:», «Dato:», «Números:», «Apunte:», «Atención:»,
   «Resumen:». Un periodista no lee una tabla: la cuenta.
5. **Exclamaciones con cuentagotas.** Una por frase como mucho, y solo en momentos grandes: salida,
   cimas, último kilómetro, meta, récords, ánimos. En el conjunto, menos de una de cada cinco frases.
6. **Nada de anuncio.** Prohibido: espectacular, increíble, impresionante, épico, exhibición, como un
   rayo, cohete, a toda máquina, visto y no visto, relámpago, de locos, aventura, sin duda, literalmente.
7. **Nada de moralejas.** Fuera las frases de taza de desayuno: «así se construyen los grandes días»,
   «dosificar es parte del plan», «guardar ahora es ganar después», «también hay que saber ir despacio».
8. **Nada de muletillas repetidas.** «El menú del día», «momento de…», «mapa en mano» y similares se usan
   una vez o ninguna. Cada banco tiene arranques distintos.
9. **Lenguaje de la casa**, sin pasarse: puerto, rampa, repecho, coronar, el techo del día, con miga,
   la carretera se pone de pie, ritmo de crucero, ir a todo gas, hay piernas.
10. **Sin hablar de los becarios** en las frases: eso ya lo dice el cartel del recuadro.

## Lo que nunca se dice (normas anteriores, siguen en vigor)
- Nada que asuste ni suponga: ni pinchazos, ni caídas, ni averías, ni cansancio (`PROHIBIDAS`).
- Nada que no sepamos: ni avituallamientos sin puntos en el track, ni el motivo de una parada (`SIN_DATOS`).
- Sin género: no sabemos si es hombre o mujer (`CON_GENERO`). Se habla del ritmo, no de la persona.
- Nada de «a {hito}» o «de {hito}»: el nombre del sitio ya lleva su artículo.
- Los lugares del mapa, solo con su nombre, su tipo, su altitud y su distancia. Nada de historia inventada.
- Ninguna suposición disfrazada: «antes de lo esperado», «lo gordo ya está hecho», «buena salida».

## Antes de publicar
`node tools/comenta-test.mjs -v` y leer la retransmisión entera de una carrera en voz alta. Si una frase
no la diría un comentarista de la Vuelta, se reescribe.
