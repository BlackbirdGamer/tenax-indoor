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

export const EMBLEMS = [
  {
    id: 'puente-nuevo-ronda', name: 'Puente Nuevo (Ronda)', kind: 'bridge',
    lat: 36.74085, lon: -5.16585, r: 70, len: 66,
    model: 'models/emblemas/puente-nuevo-ronda.glb',
    // La Legión 101 lo cruza en el km 2,3. 98 m sobre el Tajo, 1751-1793.
  },
];
