// Catálogo de la tienda: cosméticos solo estéticos, se compran con puntos TENAX.
// Cada producto define los colores de su parte del ciclista (ver kit.js). Sin colores = la equipación original.
//   maillot:    m principal, s costados, w hombros/mangas, a franja y puños, t cuello y cremallera
//   culote:     b culote, h borde de la pernera
//   guantes:    g guante, ga ribete      calcetines: k calcetín, kb franja
//   casco:      shell carcasa, vent rejillas      gafas: lens lente, frame montura
//   zapatillas: up empeine, sole suela
//   bici:       frame cuadro, c1 bandas, c2 detalles, wh piezas claras, tape cinta, saddle sillín, rim llantas
//   maillot p:  dibujo opcional { type: bandas|degradado|diagonal|lunares|pecho, c: color, ... } (kit.js)
//   casco shape: 'aero' = contrarreloj (cola larga, pocas rejillas)

export const SLOTS = [
  { id: 'maillot', name: 'Maillots' },
  { id: 'culote', name: 'Culotes' },
  { id: 'casco', name: 'Cascos' },
  { id: 'gafas', name: 'Gafas' },
  { id: 'zapatillas', name: 'Zapatillas' },
  { id: 'guantes', name: 'Guantes' },
  { id: 'calcetines', name: 'Calcetines' },
  { id: 'bici_carretera', name: 'Bicis de carretera' },
  { id: 'bici_montana', name: 'Bicis de montaña' },
];

export const RARITY = {
  comun: { name: 'Común' }, rara: { name: 'Rara' }, epica: { name: 'Épica' }, legendaria: { name: 'Legendaria' },
};

// [id, marca, hueco, nombre, rareza, precio, colores]
const RAW = [
  ['tenax-maillot', 'tenax', 'maillot', 'Maillot TENAX Oliva', 'comun', 0, null],
  ['tenax-culote', 'tenax', 'culote', 'Culote TENAX Negro', 'comun', 0, null],
  ['tenax-casco', 'tenax', 'casco', 'Casco TENAX Blanco', 'comun', 0, null],
  ['tenax-gafas', 'tenax', 'gafas', 'Gafas TENAX Naranja', 'comun', 0, null],
  ['tenax-zapatillas', 'tenax', 'zapatillas', 'Zapatillas TENAX Blancas', 'comun', 0, null],
  ['tenax-guantes', 'tenax', 'guantes', 'Guantes TENAX', 'comun', 0, null],
  ['tenax-calcetines', 'tenax', 'calcetines', 'Calcetines TENAX', 'comun', 0, null],
  ['tenax-carretera', 'tenax', 'bici_carretera', 'TENAX Aero Negra', 'comun', 0, null],
  ['tenax-montana', 'tenax', 'bici_montana', 'TENAX Trail Negra', 'comun', 0, null],
  ['tenax-arena', 'tenax', 'maillot', 'Maillot TENAX Arena', 'rara', 600, { m: '#c8b48a', s: '#a8946a', w: '#4b5320', a: '#ff6a13', t: '#4b5320', logo: '#4b5320' }],

  ['velanima-corsa', 'velanima', 'maillot', 'Maillot Velánima Corsa', 'epica', 1500, { m: '#6d1a2a', s: '#4a0f1c', w: '#efe6d2', a: '#b8924a', t: '#2a0d13', logo: '#b8924a' }],
  ['velanima-culote', 'velanima', 'culote', 'Culote Velánima Corsa', 'rara', 700, { b: '#2a0d13', h: '#b8924a' }],
  ['velanima-campione', 'velanima', 'maillot', 'Maillot Velánima Campione', 'legendaria', 4000, { m: '#f4efe4', s: '#e6dcc6', w: '#b8924a', a: '#6d1a2a', t: '#b8924a', logo: '#6d1a2a' }],
  ['velanima-guantes', 'velanima', 'guantes', 'Guantes Velánima', 'comun', 250, { g: '#efe6d2', ga: '#6d1a2a' }],

  ['solano-atardecer', 'solano', 'maillot', 'Maillot Solano Atardecer', 'rara', 600, { m: '#c4572e', s: '#a8431f', w: '#e9d8b8', a: '#2a1f1a', t: '#2a1f1a', logo: '#e9d8b8' }],
  ['solano-culote', 'solano', 'culote', 'Culote Solano Arena', 'comun', 300, { b: '#cdb994', h: '#c4572e' }],
  ['solano-calcetines', 'solano', 'calcetines', 'Calcetines Solano Club', 'comun', 150, { k: '#e9d8b8', kb: '#c4572e' }],

  ['gelida-artica', 'gelida', 'maillot', 'Chaqueta Gélida Ártica', 'epica', 1400, { m: '#1f2a33', s: '#2c3a46', w: '#8fd3f4', a: '#ffffff', t: '#8fd3f4', logo: '#8fd3f4' }],
  ['gelida-culote', 'gelida', 'culote', 'Culote Gélida Térmico', 'rara', 650, { b: '#1f2a33', h: '#8fd3f4' }],
  ['gelida-guantes', 'gelida', 'guantes', 'Guantes Gélida Thermo', 'comun', 250, { g: '#1f2a33', ga: '#8fd3f4' }],

  ['nimbo-aire', 'nimbo', 'casco', 'Casco Nimbo Aire', 'comun', 300, { shell: '#2b2f36', vent: '#c6f432' }],
  ['nimbo-cumulo', 'nimbo', 'casco', 'Casco Nimbo Cúmulo', 'rara', 800, { shell: '#f7f7f4', vent: '#8a9099' }],
  ['nimbo-crono', 'nimbo', 'casco', 'Casco Nimbo Crono', 'epica', 1800, { shell: '#c6f432', vent: '#2b2f36', shape: 'aero' }],
  ['nimbo-crono-noche', 'nimbo', 'casco', 'Casco Nimbo Crono Noche', 'epica', 2000, { shell: '#16181c', vent: '#c6f432', shape: 'aero' }],
  ['ferrovento-elmo', 'ferrovento', 'casco', 'Casco Ferrovento Elmo', 'rara', 700, { shell: '#12355b', vent: '#d4a64a' }],
  ['windkant-helm', 'windkant', 'casco', 'Casco Windkant Helm', 'rara', 750, { shell: '#f4f6f8', vent: '#00d2c4' }],

  ['lucerna-noche', 'lucerna', 'gafas', 'Gafas Lucerna Noche', 'comun', 250, { lens: '#1c1c22', frame: '#111111' }],
  ['lucerna-prisma', 'lucerna', 'gafas', 'Gafas Lucerna Prisma', 'rara', 600, { lens: '#ff5a5f', frame: '#2d1e6b' }],
  ['lucerna-glaciar', 'lucerna', 'gafas', 'Gafas Lucerna Glaciar', 'epica', 1300, { lens: '#38d6c4', frame: '#ffffff' }],

  ['passeri-volo', 'passeri', 'zapatillas', 'Zapatillas Passeri Volo', 'rara', 800, { up: '#16161a', sole: '#c9a24a' }],
  ['passeri-rosso', 'passeri', 'zapatillas', 'Zapatillas Passeri Rosso', 'rara', 700, { up: '#9e1b22', sole: '#16161a' }],
  ['passeri-bianco', 'passeri', 'zapatillas', 'Zapatillas Passeri Bianco Oro', 'epica', 1600, { up: '#f7f4ec', sole: '#c9a24a' }],

  ['ferrovento-classica', 'ferrovento', 'bici_carretera', 'Ferrovento Classica', 'epica', 2500, { frame: '#12355b', c1: '#d4a64a', c2: '#b3262e', wh: '#f2ead8', tape: '#f2ead8', saddle: '#12355b', rim: '#b9bcc2', logo: '#d4a64a' }],
  ['ferrovento-corona', 'ferrovento', 'bici_carretera', 'Ferrovento Corona', 'legendaria', 6000, { frame: '#f2ead8', c1: '#12355b', c2: '#d4a64a', wh: '#d4a64a', tape: '#12355b', saddle: '#12355b', rim: '#c9a24a', logo: '#12355b' }],
  ['windkant-strom', 'windkant', 'bici_carretera', 'Windkant Strom', 'epica', 2800, { frame: '#f4f6f8', c1: '#111418', c2: '#00d2c4', wh: '#111418', tape: '#111418', saddle: '#111418', logo: '#111418' }],
  ['windkant-klinge', 'windkant', 'bici_carretera', 'Windkant Klinge', 'legendaria', 5500, { frame: '#111418', c1: '#00d2c4', c2: '#00d2c4', wh: '#2a2f36', tape: '#111418', rim: '#0b0d10', logo: '#00d2c4' }],

  ['montaraz-senda', 'montaraz', 'bici_montana', 'Montaraz Senda', 'rara', 1800, { frame: '#8a6b4a', c1: '#f4efe2', c2: '#e0a526', logo: '#f4efe2' }],
  ['montaraz-jabali', 'montaraz', 'bici_montana', 'Montaraz Jabalí', 'epica', 2600, { frame: '#e0a526', c1: '#23442e', c2: '#23442e', wh: '#f4efe2', logo: '#23442e' }],
  ['montaraz-lince', 'montaraz', 'bici_montana', 'Montaraz Lince', 'legendaria', 5000, { frame: '#23442e', c1: '#e0a526', c2: '#f4efe2', logo: '#e0a526' }],

  ['ruedaloca-sonrisa', 'ruedaloca', 'calcetines', 'Calcetines Ruedaloca Sonrisa', 'comun', 100, { k: '#ffd23f', kb: '#ff4f8b' }],
  ['ruedaloca-rayas', 'ruedaloca', 'calcetines', 'Calcetines Ruedaloca Rayas', 'comun', 100, { k: '#ff4f8b', kb: '#2a2140' }],
  ['ruedaloca-guantes', 'ruedaloca', 'guantes', 'Guantes Ruedaloca Chillones', 'comun', 150, { g: '#ff4f8b', ga: '#ffd23f' }],
];

// Maillots y culotes lisos: un solo color en toda la prenda (el nombre de la marca, en la espalda, en otro)
const liso = (c, logo) => ({ m: c, s: c, w: c, a: c, t: c, logo });
const PLAIN = [
  // marca, [nombre del color, color, color del rótulo] x2, culote [nombre, color]
  ['tenax', 'TENAX', [['Oliva', '#4b5320', '#ff6a13'], ['Naranja', '#ff6a13', '#1b1e12']], ['Oliva', '#4b5320']],
  ['velanima', 'Velánima', [['Burdeos', '#6d1a2a', '#b8924a'], ['Marfil', '#efe6d2', '#6d1a2a']], ['Burdeos', '#4a0f1c']],
  ['solano', 'Solano', [['Terracota', '#c4572e', '#e9d8b8'], ['Arena', '#e9d8b8', '#c4572e']], ['Terracota', '#a8431f']],
  ['gelida', 'Gélida', [['Hielo', '#8fd3f4', '#1f2a33'], ['Grafito', '#1f2a33', '#8fd3f4']], ['Grafito', '#1f2a33']],
  ['nimbo', 'Nimbo', [['Lima', '#c6f432', '#2b2f36'], ['Grafito', '#2b2f36', '#c6f432']], ['Grafito', '#2b2f36']],
  ['lucerna', 'Lucerna', [['Índigo', '#2d1e6b', '#ffd23f'], ['Coral', '#ff5a5f', '#2d1e6b']], ['Índigo', '#2d1e6b']],
  ['passeri', 'Passeri', [['Nero', '#16161a', '#c9a24a'], ['Oro', '#c9a24a', '#16161a']], ['Nero', '#16161a']],
  ['ferrovento', 'Ferrovento', [['Azul', '#12355b', '#d4a64a'], ['Rojo', '#b3262e', '#f2ead8']], ['Azul', '#12355b']],
  ['windkant', 'Windkant', [['Negro', '#111418', '#00d2c4'], ['Cian', '#00d2c4', '#111418']], ['Negro', '#111418']],
  ['montaraz', 'Montaraz', [['Bosque', '#23442e', '#e0a526'], ['Mostaza', '#e0a526', '#23442e']], ['Bosque', '#23442e']],
  ['ruedaloca', 'Ruedaloca', [['Rosa', '#ff4f8b', '#ffd23f'], ['Amarillo', '#ffd23f', '#2a2140']], ['Rosa', '#ff4f8b']],
];
for (const [brand, bn, jerseys, [cn, cc]] of PLAIN) {
  for (const [n, c, logo] of jerseys) RAW.push([`${brand}-liso-${n.toLowerCase()}`, brand, 'maillot', `Maillot ${bn} ${n} liso`, 'comun', 300, liso(c, logo)]);
  RAW.push([`${brand}-culote-liso`, brand, 'culote', `Culote ${bn} ${cn} liso`, 'comun', 200, { b: cc, h: cc }]);
}

// Maillots con dibujo: base de un color y un segundo color en bandas, degradado, banda diagonal o lunares
const dib = (c, logo, p) => ({ ...liso(c, logo), p });
RAW.push(
  ['tenax-diagonal', 'tenax', 'maillot', 'Maillot TENAX Diagonal', 'rara', 700, dib('#4b5320', '#f1f0ea', { type: 'diagonal', c: '#ff6a13' })],
  ['velanima-ocaso', 'velanima', 'maillot', 'Maillot Velánima Ocaso', 'epica', 1600, dib('#6d1a2a', '#b8924a', { type: 'degradado', c: '#140a0d' })],
  ['solano-rayas', 'solano', 'maillot', 'Maillot Solano Rayas', 'rara', 750, dib('#e9d8b8', '#c4572e', { type: 'bandas', c: '#c4572e', w: 0.05 })],
  ['gelida-escarcha', 'gelida', 'maillot', 'Maillot Gélida Escarcha', 'rara', 800, dib('#1f2a33', '#ffffff', { type: 'degradado', c: '#8fd3f4' })],
  ['nimbo-relampago', 'nimbo', 'maillot', 'Maillot Nimbo Relámpago', 'rara', 750, dib('#2b2f36', '#c6f432', { type: 'diagonal', c: '#c6f432', w: 0.035 })],
  ['lucerna-aurora', 'lucerna', 'maillot', 'Maillot Lucerna Aurora', 'rara', 800, dib('#2d1e6b', '#ffd23f', { type: 'degradado', c: '#ff5a5f' })],
  ['passeri-fascia', 'passeri', 'maillot', 'Maillot Passeri Fascia', 'rara', 750, dib('#16161a', '#c9a24a', { type: 'pecho', c: '#c9a24a', h: 1.38 })],
  ['ferrovento-tricolore', 'ferrovento', 'maillot', 'Maillot Ferrovento Fascia', 'epica', 1400, dib('#f2ead8', '#12355b', { type: 'pecho', c: '#12355b', h: 1.36 })],
  ['windkant-schnitt', 'windkant', 'maillot', 'Maillot Windkant Schnitt', 'rara', 800, dib('#f4f6f8', '#111418', { type: 'diagonal', c: '#00d2c4', w: 0.06 })],
  ['montaraz-cumbres', 'montaraz', 'maillot', 'Maillot Montaraz Cumbres', 'rara', 700, dib('#23442e', '#e0a526', { type: 'bandas', c: '#2f5a3c', w: 0.07 })],
  ['ruedaloca-lunares', 'ruedaloca', 'maillot', 'Maillot Ruedaloca Lunares', 'rara', 650, dib('#ffffff', '#ff4f8b', { type: 'lunares', c: '#ff4f8b' })],
  ['ruedaloca-chicle', 'ruedaloca', 'maillot', 'Maillot Ruedaloca Chicle', 'comun', 400, dib('#ffd23f', '#2a2140', { type: 'lunares', c: '#2a2140', g: 0.06, r: 0.016 })],
);

export const ITEMS = RAW.map(([id, brand, slot, name, rarity, price, colors]) => ({ id, brand, slot, name, rarity, price, colors }));
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Colores originales de la equipación TENAX (los de tools/build_rider.py), para las muestras de la tienda
export const DEFAULT_COLORS = {
  maillot: { m: '#4b5320', s: '#3c4419', w: '#f1f0ea', a: '#ff6a13', t: '#141517' },
  culote: { b: '#141517', h: '#3a3c40' },
  guantes: { g: '#1d1f23', ga: '#ff6a13' },
  calcetines: { k: '#f5f5f3', kb: '#ff6a13' },
  casco: { shell: '#f4f4f4', vent: '#151515' },
  gafas: { lens: '#ff7a13', frame: '#f4f4f4' },
  zapatillas: { up: '#e9e9e4', sole: '#151517' },
  bici_carretera: { frame: '#16181c', c1: '#4b5320', c2: '#ff6a13', wh: '#f0f0ee' },
  bici_montana: { frame: '#16181c', c1: '#4b5320', c2: '#ff6a13', wh: '#f0f0ee' },
};

// Grupos de la tienda (pestañas grandes) y sus huecos
export const GROUPS = [
  { id: 'ropa', name: 'Ropa', slots: ['maillot', 'culote', 'calcetines', 'guantes'] },
  { id: 'equipo', name: 'Equipo', slots: ['casco', 'gafas', 'zapatillas'] },
  { id: 'bicis', name: 'Bicis', slots: ['bici_carretera', 'bici_montana'] },
];

// Lo que cuenta la ficha de cada marca (todas inventadas)
export const BRAND_INFO = {
  tenax: 'La equipación de la casa. Oliva, blanco y naranja, la misma de la app.',
  velanima: 'Ropa de competición de corte italiano: burdeos, marfil y detalles dorados.',
  solano: 'Club de ciudad y salidas de domingo. Colores de tierra y atardecer.',
  gelida: 'Ropa técnica de invierno para los días de hielo y niebla.',
  nimbo: 'Cascos ligeros y ventilados, y cascos de contrarreloj para ir rápido.',
  lucerna: 'Gafas de pantalla envolvente con lentes de espejo de color.',
  passeri: 'Zapatillas hechas a mano con suela de carbono y detalles dorados.',
  ferrovento: 'Bicis clásicas de acero con alma italiana: azul, oro y rojo.',
  windkant: 'Bicis aerodinámicas de ingeniería alemana. Negro y cian.',
  montaraz: 'Bicis de montaña y gravel para salir del asfalto.',
  ruedaloca: 'Calcetines, guantes y maillots divertidos de colores chillones.',
};
export const PATTERN_NAME = { bandas: 'rayas', degradado: 'degradado', diagonal: 'banda diagonal', lunares: 'lunares', pecho: 'franja en el pecho' };
