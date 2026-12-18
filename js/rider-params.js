// Ciclista realista (generado con Blender + MPFB por tools/build_rider.py).
// Ejes glTF: x lateral (+x = izquierda del ciclista), y arriba, z delante; origen en el suelo bajo el pedalier.
// El pedaleo va en una animación de una vuelta de biela (piernas, pies, bielas y pedales);
// la app solo elige el instante de la vuelta según la cadencia y gira las ruedas.
export const RIDER_PARAMS = {
  carretera: { model: 'ciclista2_carretera.glb', v: 7, menuV: 3, standV: 2, ttV: 1, bb: [0, 0.27, 0], crank: 0.1725, wheelR: 0.34, axleR: [0, 0.34, -0.41], axleF: [0, 0.34, 0.6] },
  montana: { model: 'ciclista2_montana.glb', v: 7, menuV: 3, standV: 2, bb: [0, 0.31, 0], crank: 0.175, wheelR: 0.37, axleR: [0, 0.37, -0.41], axleF: [0, 0.37, 0.72] },
};

// Ciclista mujer (sexo en Datos personales): mismos huesos, UV y materiales; archivos *_mujer.glb.
// WOMAN[tipo] = versiones de sus archivos; si un tipo no está, se usa el hombre.
export const WOMAN = {
  carretera: { v: 1, menuV: 1, standV: 1, ttV: 1, streetV: 1 },
  montana: { v: 1, menuV: 1, standV: 1, streetV: 1 },
};
export function riderSex() {
  try { return JSON.parse(localStorage.getItem('rodillo3d.settings') || '{}').sex === 'mujer' ? 'mujer' : 'hombre'; } catch { return 'hombre'; }
}
// Archivos del ciclista propio según el tipo de bici y el sexo: url (malla y pedaleo), menuUrl (Inicio), standUrl (de pie),
// ttUrl (contrarreloj), streetUrl (ropa de calle). key distingue la caché (carretera / carretera_mujer).
export function riderSet(kind, sex = riderSex()) {
  const base = RIDER_PARAMS[kind] || RIDER_PARAMS.carretera;
  const w = sex === 'mujer' ? WOMAN[kind] : null;
  const s = w ? '_mujer' : '', V = w || base;
  return {
    ...base, sex: w ? 'mujer' : 'hombre', key: kind + s,
    url: `models/ciclista2_${kind}${s}.glb?v=${V.v}`,
    menuUrl: `models/ciclista_menu_${kind}${s}.glb?v=${V.menuV || 1}`,
    standUrl: V.standV ? `models/ciclista_pie_${kind}${s}.glb?v=${V.standV}` : null,
    ttUrl: V.ttV ? `models/ciclista_tt_${kind}${s}.glb?v=${V.ttV}` : null,
    streetUrl: `models/calle_${kind}${s}.glb?v=${V.streetV || 1}`,
  };
}

// Biela: gira con la cadencia; sin pedalear (rueda libre) se queda con los pedales nivelados, como hace un ciclista
export function coastCrank(a, cadence, dt) {
  const TAU = 2 * Math.PI;
  if (cadence >= 1) return (a + (cadence / 60) * TAU * dt) % TAU;
  a = ((a % TAU) + TAU) % TAU;
  const lv = a < Math.PI ? Math.PI / 2 : 1.5 * Math.PI;   // pie derecho atrás o delante
  const d = lv - a, step = 2.5 * dt;
  return Math.abs(d) <= step ? lv : a + Math.sign(d) * step;
}
