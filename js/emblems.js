// PUNTOS EMBLEMÁTICOS (norma del CEO, 18-dic-2026; vale para cualquier carrera, también las nuevas)
//
// En cada carrera hay unos pocos sitios que todo el que la corre reconoce (un puente, una iglesia, una cuesta
// famosa, la salida y la meta). Antes de preparar una carrera:
//  1. Se investiga cuáles son sus puntos más reconocibles (fotos públicas, la web de la carrera, crónicas).
//  2. Esos sitios se modelan a mano por script (tools/build_emblems.py, Blender en modo fondo, sin tarjeta
//     gráfica) con mucha más calidad que el resto: forma fiel, sus colores y detalles que se reconozcan.
//  3. Se apuntan aquí con su posición real. La app los pone en su sitio en CUALQUIER ruta que pase por allí,
//     así que también los disfruta quien importe su propio recorrido.
// Mismas reglas que todo lo demás: nada en la trayectoria del ciclista, nada inventado, sin marcas ajenas.
//
// kind: 'bridge' = sustituye al puente de piedra genérico del tramo de la ruta que cruza a menos de r metros
//       (el modelo va con su firme a la altura de la calzada y alineado con la ruta).
// kind: 'photo' = fotógrafo fijo en ese punto del recorrido (a menos de r metros de la ruta), mirando a los ciclistas
//       que llegan y haciéndoles fotos (js/fans.js). Para los sitios donde en la carrera real siempre hay uno.
//       Con selfieBack: [lat, lon], además, gente parada haciéndose fotos con ese sitio a la espalda, y la vista
//       hacia ese sitio queda siempre despejada. paving: 'cobbles' + paveR = camino empedrado alrededor.

export const EMBLEMS = [
  {
    id: 'puente-nuevo-ronda', name: 'Puente Nuevo (Ronda)', kind: 'bridge',
    lat: 36.74085, lon: -5.16585, r: 70, len: 66,
    model: 'models/emblemas/puente-nuevo-ronda.glb',
    // La Legión 101 lo cruza en el km 2,3. 98 m sobre el Tajo, 1751-1793.
  },
  {
    // El fotógrafo más conocido de La Legión 101 (CEO, 18-dic-2026): en la cuesta del Cachondeo, la subida final a
    // Ronda, a la misma altura que el Puente Nuevo (km 100,3 del recorrido de 2025), de cara a los que suben.
    id: 'fotografo-cachondeo', kind: 'photo', // sin name: en la lista del visor ya lo pone js/hitos.js
    lat: 36.740724, lon: -5.170457, r: 40,
    // Lo más típico de la carrera (CEO): la gente se baja de la bici aquí y se hace la foto con el puente a la
    // espalda. selfieBack = hacia dónde queda el fondo de la foto; fans.js pone de 6 a 10 personas, solas, en pareja
    // o en grupo, distintas cada vez que se abre la ruta y siempre fuera de la calzada.
    selfieBack: [36.74085, -5.16585],
    // Foto de referencia del CEO (18-dic): camino empedrado, el Puente Nuevo de frente y en alto, el Parador a su
    // izquierda. Desde aquí el puente TIENE que verse: cartoon.js no dibuja los edificios que tapen esa vista
    // (_blocksView) y pinta empedrado el camino a menos de paveR metros (_cobbled).
    paving: 'cobbles', paveR: 110,
    // del puente (98 m de alto) deben verse al menos los 70 m de arriba aunque el relieve cargado no tenga el tajo
    viewDrop: 70,
  },
];
