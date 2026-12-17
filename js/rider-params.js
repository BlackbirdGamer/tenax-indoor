// Ciclista realista (generado con Blender + MPFB por tools/build_rider.py).
// Ejes glTF: x lateral (+x = izquierda del ciclista), y arriba, z delante; origen en el suelo bajo el pedalier.
// El pedaleo va en una animación de una vuelta de biela (piernas, pies, bielas y pedales);
// la app solo elige el instante de la vuelta según la cadencia y gira las ruedas.
export const RIDER_PARAMS = {
  carretera: { model: 'ciclista2_carretera.glb', v: 5, menuV: 1, bb: [0, 0.27, 0], crank: 0.1725, wheelR: 0.34, axleR: [0, 0.34, -0.41], axleF: [0, 0.34, 0.6] },
  montana: { model: 'ciclista2_montana.glb', v: 5, menuV: 1, bb: [0, 0.31, 0], crank: 0.175, wheelR: 0.37, axleR: [0, 0.37, -0.41], axleF: [0, 0.37, 0.72] },
};
