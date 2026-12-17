// Catálogo de la tienda: cosméticos solo estéticos, se compran con puntos TENAX.
// Cada producto define los colores de su parte del ciclista (ver kit.js). Sin colores = la equipación original.
//   maillot:    m principal, s costados, w hombros/mangas, a franja y puños, t cuello y cremallera
//   culote:     b culote, h borde de la pernera
//   guantes:    g guante, ga ribete      calcetines: k calcetín, kb franja
//   casco:      shell carcasa, vent rejillas      gafas: lens lente, frame montura
//   zapatillas: up empeine, sole suela
//   bici:       frame cuadro, c1 bandas, c2 detalles, wh piezas claras, tape cinta, saddle sillín, rim llantas
//   maillot p:  dibujo opcional { type: bandas|degradado|diagonal|lunares|pecho, c: color, ... } (kit.js)
//   casco shape: carretera | aero (contrarreloj) | aerocarretera | ligero | urbano | mtb; size: talla 0,96..1,06
//   bici tt: true = de contrarreloj/triatlón (acoples, manillar de cabra, sillín adelantado y postura acoplada)
//   bici tubo: { w ancho, d canto (perfil), mat alu|acero|carbono } del cuadro (kit.js frameTubes)
//   bidon:      b cuerpo, c tapón, logo color del nombre (lleva el escudo y el nombre de la marca a cada lado)
//   ev:         dibujos de las prendas conmemorativas (textos, bandera, emblema; kit.js paintArt). Solo salen en «Conmemorativos»
//   calle_arriba / calle_abajo: ropa de calle solo para Inicio (home3d.js): tipo sudadera|chaqueta, c1 tela, c2 franjas/cordones, franjas 0|1|2 (por defecto 2); calle_pies: c1 zapatilla, c2 suela
//   ruedas:     depth perfil de la llanta (m), rim color, logo color de las letras, disc rueda trasera lenticular
//   calcetines p: dibujo como el del maillot (bandas, lunares, degradado, cuadros, chevron)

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
  { id: 'ruedas', name: 'Ruedas' },
  { id: 'bidon', name: 'Bidones' },
  { id: 'calle_arriba', name: 'Sudaderas y chaquetas' },
  { id: 'calle_abajo', name: 'Pantalones' },
  { id: 'calle_pies', name: 'Zapatillas de calle' },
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
  ['tenax-bidon', 'tenax', 'bidon', 'Bidón TENAX Blanco', 'comun', 0, null],
  ['tenax-sudadera', 'tenax', 'calle_arriba', 'Sudadera TENAX Arena', 'comun', 0, null],
  ['tenax-pantalon', 'tenax', 'calle_abajo', 'Pantalón de chándal TENAX Gris', 'comun', 0, null],
  ['tenax-zapas-calle', 'tenax', 'calle_pies', 'Zapatillas de calle TENAX Blancas', 'comun', 0, null],
  ['tenax-carretera', 'tenax', 'bici_carretera', 'TENAX Alu Negra (de serie)', 'comun', 0, null],
  ['tenax-montana', 'tenax', 'bici_montana', 'TENAX Trail Alu Negra (de serie)', 'comun', 0, null],
  ['tenax-ruedas', 'tenax', 'ruedas', 'Ruedas TENAX 30 de serie', 'comun', 0, null],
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

  ['ferrovento-classica', 'ferrovento', 'bici_carretera', 'Ferrovento Classica', 'epica', 2500, { frame: '#12355b', c1: '#d4a64a', c2: '#b3262e', wh: '#f2ead8', tape: '#f2ead8', saddle: '#12355b', rim: '#b9bcc2', logo: '#d4a64a' , tubo: { w: 0.8, d: 0.8, mat: 'acero' } }],
  ['ferrovento-corona', 'ferrovento', 'bici_carretera', 'Ferrovento Corona', 'legendaria', 6000, { frame: '#f2ead8', c1: '#12355b', c2: '#d4a64a', wh: '#d4a64a', tape: '#12355b', saddle: '#12355b', rim: '#c9a24a', logo: '#12355b' , tubo: { w: 0.85, d: 0.85, mat: 'acero' } }],
  ['windkant-strom', 'windkant', 'bici_carretera', 'Windkant Strom', 'epica', 2800, { frame: '#f4f6f8', c1: '#111418', c2: '#00d2c4', wh: '#111418', tape: '#111418', saddle: '#111418', logo: '#111418' , tubo: { w: 1.3, d: 2.0, mat: 'carbono' } }],
  ['windkant-klinge', 'windkant', 'bici_carretera', 'Windkant Klinge', 'legendaria', 5500, { frame: '#111418', c1: '#00d2c4', c2: '#00d2c4', wh: '#2a2f36', tape: '#111418', rim: '#0b0d10', logo: '#00d2c4' , tubo: { w: 1.45, d: 2.6, mat: 'carbono' } }],

  ['montaraz-senda', 'montaraz', 'bici_montana', 'Montaraz Senda', 'rara', 1800, { frame: '#8a6b4a', c1: '#f4efe2', c2: '#e0a526', logo: '#f4efe2' , tubo: { w: 1.1, d: 1.2, mat: 'alu' } }],
  ['montaraz-jabali', 'montaraz', 'bici_montana', 'Montaraz Jabalí', 'epica', 2600, { frame: '#e0a526', c1: '#23442e', c2: '#23442e', wh: '#f4efe2', logo: '#23442e' , tubo: { w: 1.3, d: 1.6, mat: 'carbono' } }],
  ['montaraz-lince', 'montaraz', 'bici_montana', 'Montaraz Lince', 'legendaria', 5000, { frame: '#23442e', c1: '#e0a526', c2: '#f4efe2', logo: '#e0a526' , tubo: { w: 1.5, d: 2.1, mat: 'carbono' } }],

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

// ---------------------------------------------------------------- colección ampliada (v0.9.78)
// Cada marca tiene su paleta y con ella salen muchos maillots (lisos, estampados y mezclas de colores), culotes,
// calcetines y guantes. Los ids no cambian entre versiones (lo comprado se guarda por id).
const PAL = {
  tenax: [['Oliva', '#4b5320'], ['Naranja', '#ff6a13'], ['Blanco', '#f1f0ea'], ['Negro', '#16181c'], ['Arena', '#c8b48a'], ['Caqui', '#7a7d4a']],
  velanima: [['Burdeos', '#6d1a2a'], ['Marfil', '#efe6d2'], ['Oro', '#b8924a'], ['Negro', '#1a1214'], ['Granate', '#4a0f1c'], ['Rosa viejo', '#c98b8f']],
  solano: [['Terracota', '#c4572e'], ['Arena', '#e9d8b8'], ['Cacao', '#2a1f1a'], ['Mostaza', '#d9a441'], ['Salvia', '#8a9a6b'], ['Teja', '#a8431f']],
  gelida: [['Hielo', '#8fd3f4'], ['Grafito', '#1f2a33'], ['Blanco', '#ffffff'], ['Glaciar', '#3d7ea6'], ['Niebla', '#b7c4cc'], ['Noche', '#0f1a24']],
  nimbo: [['Lima', '#c6f432'], ['Grafito', '#2b2f36'], ['Blanco', '#f7f7f4'], ['Cielo', '#69b7e8'], ['Gris', '#8a9099'], ['Tormenta', '#3c4a5a']],
  lucerna: [['Índigo', '#2d1e6b'], ['Coral', '#ff5a5f'], ['Sol', '#ffd23f'], ['Turquesa', '#38d6c4'], ['Lila', '#9b7fd1'], ['Noche', '#15102e']],
  passeri: [['Nero', '#16161a'], ['Oro', '#c9a24a'], ['Bianco', '#f7f4ec'], ['Rosso', '#9e1b22'], ['Cuoio', '#8a5a33'], ['Grigio', '#5a5c61']],
  ferrovento: [['Azul', '#12355b'], ['Rojo', '#b3262e'], ['Oro', '#d4a64a'], ['Crema', '#f2ead8'], ['Celeste', '#6fa3c8'], ['Verde', '#2e6b4a']],
  windkant: [['Negro', '#111418'], ['Cian', '#00d2c4'], ['Blanco', '#f4f6f8'], ['Plata', '#a9b0b8'], ['Grafito', '#2a2f36'], ['Petróleo', '#0d5c63']],
  montaraz: [['Bosque', '#23442e'], ['Mostaza', '#e0a526'], ['Corteza', '#8a6b4a'], ['Hueso', '#f4efe2'], ['Musgo', '#5c7a3a'], ['Roca', '#6b6a64']],
  ruedaloca: [['Rosa', '#ff4f8b'], ['Amarillo', '#ffd23f'], ['Morado', '#2a2140'], ['Menta', '#5ce0b0'], ['Naranja', '#ff8a3d'], ['Azul', '#3d7bff']],
  tobilla: [['Turquesa', '#00a6a6'], ['Ámbar', '#ffb000'], ['Blanco', '#ffffff'], ['Pino', '#0b4f4f'], ['Fresa', '#ff5d73'], ['Cielo', '#8fdcf0']],
  calzurro: [['Rojo', '#d7263d'], ['Verde', '#1b998b'], ['Crema', '#f6f1e1'], ['Café', '#2b1b17'], ['Mostaza', '#e3b23c'], ['Marino', '#1d3557']],
  cupula: [['Pizarra', '#3d5a80'], ['Coral', '#ee6c4d'], ['Hielo', '#e0fbfc'], ['Tinta', '#293241'], ['Cielo', '#98c1d9'], ['Arena', '#e9d6b4']],
  aquilon: [['Negro', '#0b0c10'], ['Plata', '#e5e5e5'], ['Rojo', '#ff3c38'], ['Grafito', '#2b2d33'], ['Blanco', '#fafafa'], ['Carmín', '#a4161a']],
  ventolera: [['Marino', '#14213d'], ['Naranja', '#fca311'], ['Perla', '#e5e5e5'], ['Negro', '#0d0d0f'], ['Acero', '#5b6b7f'], ['Arena', '#d8c3a5']],
};
const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const far = (c, list) => list.map((x) => x[1]).filter((x) => x !== c).sort((a, b) => Math.abs(lum(b) - lum(c)) - Math.abs(lum(a) - lum(c)))[0];
const BN = {};
const has = new Set(RAW.map((r) => r[0]));
const add = (r) => { if (!has.has(r[0])) { has.add(r[0]); RAW.push(r); } };
const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
// estampados del maillot: [tipo, nombre, parámetros]
const PATS = [
  ['bandas', 'Rayas', { w: 0.05 }], ['degradado', 'Degradado', {}], ['diagonal', 'Banda', {}], ['lunares', 'Lunares', {}],
  ['pecho', 'Franja', { h: 1.37 }], ['verticales', 'Líneas', { w: 0.03 }], ['chevron', 'Uves', { w: 0.04 }], ['cuadros', 'Cuadros', { w: 0.045 }],
  ['cintura', 'Cintura', { h: 1.2 }], ['bicolor', 'Partido', {}],
];
const MIX = [['Contraste', 1, 0, 1, 0], ['Mangas', 0, 0, 1, 2], ['Costados', 0, 1, 0, 2], ['Tricolor', 0, 1, 2, 1]];
export function brandName(id) { return BN[id] || id; }
for (const [brand, pal] of Object.entries(PAL)) {
  const bn = { tenax: 'TENAX', velanima: 'Velánima', solano: 'Solano', gelida: 'Gélida', nimbo: 'Nimbo', lucerna: 'Lucerna', passeri: 'Passeri', ferrovento: 'Ferrovento', windkant: 'Windkant', montaraz: 'Montaraz', ruedaloca: 'Ruedaloca', tobilla: 'Tobilla', calzurro: 'Calzurro', cupula: 'Cúpula', aquilon: 'Aquilón', ventolera: 'Ventolera' }[brand];
  BN[brand] = bn;
  // maillots lisos: uno por color de la paleta
  pal.forEach(([n, c]) => add([`${brand}-liso-${slug(n)}`, brand, 'maillot', `Maillot ${bn} ${n} liso`, 'comun', 300, liso(c, far(c, pal))]));
  // estampados: cada dibujo con dos colores de la marca que contrasten
  PATS.forEach(([type, pn, par], i) => {
    const base = pal[i % pal.length][1], pc = far(base, pal.slice(0, 4));
    add([`${brand}-${type}`, brand, 'maillot', `Maillot ${bn} ${pn}`, i % 3 === 2 ? 'epica' : 'rara', i % 3 === 2 ? 1300 + i * 30 : 600 + i * 30,
      { ...liso(base, type === 'pecho' || type === 'bicolor' ? pc : far(base, pal)), p: { type, c: pc, ...par } }]);
  });
  // mezclas de colores por zonas (cuerpo, costados, mangas, franja)
  MIX.forEach(([mn, im, is, iw, ia], k) => {
    const sh = (o) => pal[(o + k) % pal.length][1];
    const m = sh(im), w = sh(iw);
    add([`${brand}-mezcla-${slug(mn)}`, brand, 'maillot', `Maillot ${bn} ${mn}`, k === 3 ? 'epica' : 'rara', k === 3 ? 1500 : 800,
      { m, s: sh(is), w, a: sh(ia), t: w, logo: far(m, pal) }]);
  });
  // edición especial
  add([`${brand}-campeon`, brand, 'maillot', `Maillot ${bn} Campeón`, 'legendaria', 4000,
    { m: pal[0][1], s: pal[0][1], w: pal[2][1], a: pal[1][1], t: pal[1][1], logo: pal[1][1], p: { type: 'chevron', c: pal[1][1], w: 0.03 } }]);
  // culotes: liso de cada uno de los tres primeros colores oscuros y con el borde de contraste
  const dark = [...pal].sort((a, b) => lum(a[1]) - lum(b[1]));
  dark.slice(0, 3).forEach(([n, c], k) => add([`${brand}-culote-${slug(n)}`, brand, 'culote', `Culote ${bn} ${n}${k ? ' con borde' : ''}`, k ? 'rara' : 'comun', k ? 450 : 250,
    { b: c, h: k ? far(c, pal) : c }]));
  // calcetines y guantes de la marca
  [[0, 1], [2, 0], [1, 3]].forEach(([a, b], k) => add([`${brand}-calcetines-${k + 1}`, brand, 'calcetines', `Calcetines ${bn} ${pal[a][0]}`, 'comun', 120 + k * 30,
    { k: pal[a][1], kb: pal[b][1] }]));
  add([`${brand}-guantes-${slug(pal[0][0])}`, brand, 'guantes', `Guantes ${bn} ${pal[0][0]}`, 'comun', 200, { g: pal[0][1], ga: far(pal[0][1], pal) }]);
}

// Calcetines con dibujo (marcas de calcetines: Tobilla, Calzurro y Ruedaloca, y algunos de las demás)
const SOCKP = [['bandas', 'a rayas', { w: 0.018 }], ['lunares', 'de lunares', { g: 0.022, r: 0.006 }], ['degradado', 'degradados', {}], ['cuadros', 'de cuadros', { w: 0.02 }], ['chevron', 'de uves', { w: 0.015 }]];
for (const brand of ['tobilla', 'calzurro', 'ruedaloca']) {
  const pal = PAL[brand], bn = BN[brand];
  pal.forEach(([n, c], i) => {
    const [type, pn, par] = SOCKP[i % SOCKP.length], pc = far(c, pal);
    add([`${brand}-calcetin-${slug(n)}-${type}`, brand, 'calcetines', `Calcetines ${bn} ${n} ${pn}`, i > 3 ? 'rara' : 'comun', i > 3 ? 500 : 180 + i * 20,
      { k: c, kb: pc, p: { type, c: pc, ...par } }]);
  });
  pal.slice(0, 3).forEach(([n, c]) => add([`${brand}-calcetin-${slug(n)}-liso`, brand, 'calcetines', `Calcetines ${bn} ${n} lisos`, 'comun', 100, { k: c, kb: c }]));
}
for (const brand of ['velanima', 'gelida', 'windkant', 'montaraz', 'solano']) {
  const pal = PAL[brand], bn = BN[brand];
  const [type, pn, par] = SOCKP[brand.length % SOCKP.length];
  add([`${brand}-calcetin-${type}`, brand, 'calcetines', `Calcetines ${bn} ${pn}`, 'rara', 450, { k: pal[0][1], kb: pal[1][1], p: { type, c: pal[1][1], ...par } }]);
}

// Cascos: formas (carretera, aero, aerocarretera, ligero, urbano, mtb) y tallas (size: 0,96 compacto … 1,06 grande)
const HSHAPE = { carretera: 'Ruta', aerocarretera: 'Aero', ligero: 'Escalador', urbano: 'Ciudad', mtb: 'Trail', aero: 'Crono' };
const HELM = {
  nimbo: [['carretera', 1], ['ligero', 0.98], ['aerocarretera', 1], ['mtb', 1.03], ['aero', 1]],
  cupula: [['urbano', 1.05], ['urbano', 1.02], ['carretera', 1.01], ['mtb', 1.04], ['ligero', 1]],
  aquilon: [['aero', 1], ['aerocarretera', 0.98], ['aero', 1.02], ['aerocarretera', 1], ['carretera', 0.97]],
};
for (const [brand, list] of Object.entries(HELM)) {
  const pal = PAL[brand], bn = BN[brand];
  list.forEach(([shape, size], i) => {
    for (let k = 0; k < 3; k++) {
      const [n, c] = pal[(i + k * 2) % pal.length], v = far(c, pal);
      const rar = shape === 'aero' ? 'epica' : shape === 'aerocarretera' || shape === 'mtb' ? 'rara' : 'comun';
      add([`${brand}-casco-${shape}-${i}-${slug(n)}`, brand, 'casco', `Casco ${bn} ${HSHAPE[shape]} ${n}`, rar,
        { comun: 300, rara: 750, epica: 1600 }[rar] + k * 50, { shell: c, vent: v, shape, size }]);
    }
  });
}
for (const brand of ['tenax', 'velanima', 'ferrovento', 'windkant', 'montaraz', 'ruedaloca', 'gelida']) {
  const pal = PAL[brand], bn = BN[brand], shape = { montaraz: 'mtb', windkant: 'aerocarretera', gelida: 'urbano' }[brand] || 'carretera';
  [0, 1].forEach((i) => { const [n, c] = pal[i]; add([`${brand}-casco-${slug(n)}`, brand, 'casco', `Casco ${bn} ${n}`, 'rara', 650, { shell: c, vent: far(c, pal), shape, size: 1 }]); });
}

// Ruedas: perfil de la llanta de carbono (depth, m) y su color. Las de serie de TENAX tienen 30 mm.
const WHEELS = [
  ['ventolera', 'V35', 0.035, 'comun', 400], ['ventolera', 'V45', 0.045, 'rara', 900], ['ventolera', 'V55', 0.055, 'rara', 1300],
  ['ventolera', 'V65', 0.065, 'epica', 2000], ['ventolera', 'V80', 0.08, 'epica', 2800], ['ventolera', 'Disco', 0.08, 'legendaria', 5000, true],
  ['windkant', 'Tief 60', 0.06, 'epica', 1900], ['windkant', 'Tief 85', 0.085, 'legendaria', 4200],
  ['ferrovento', 'Basso 40', 0.04, 'rara', 1000], ['montaraz', 'Trail 30', 0.03, 'comun', 500],
];
for (const [brand, model, depth, rar, price, disc] of WHEELS) {
  const pal = PAL[brand], bn = BN[brand];
  const looks = [['Carbono', '#17181b', pal[1][1]], ['Mate', '#2a2c30', '#f2f2f2'], [pal[2][0], pal[2][1], pal[0][1]]];
  looks.slice(0, disc ? 1 : brand === 'ventolera' ? 3 : 2).forEach(([n, c, l], k) => add([`${brand}-ruedas-${slug(model)}-${slug(n)}`, brand, 'ruedas',
    `Ruedas ${bn} ${model} ${n}`, rar, price + k * 100, { depth, rim: c, logo: l, disc: !!disc }]));
}

// Cuadros por niveles: de aluminio fino y barato a carbono cada vez más ancho, hasta las «bestias» de tubos enormes.
// tubo: w ancho de los tubos (lado), d canto (alto, perfil aero), mat alu | acero | carbono (brillo). TENAX de serie: alu fino.
const FRAME_TIERS = [
  ['alu', 0.85, 0.9, 'alu', 'comun', 300], ['sport', 0.95, 1.1, 'alu', 'comun', 650], ['carbono', 1.05, 1.4, 'carbono', 'rara', 1100],
  ['pro', 1.15, 1.8, 'carbono', 'epica', 1900], ['aero', 1.3, 2.4, 'carbono', 'epica', 3000], ['bestia', 1.5, 3.1, 'carbono', 'legendaria', 5500],
];
const FRAME_NAMES = {
  ferrovento: ['Strada', 'Gran Fondo', 'Carbonio', 'Corsa', 'Freccia', 'Mostro'],
  windkant: ['Basis', 'Tempo', 'Faser', 'Sprint', 'Kante', 'Orkan'],
  montaraz: ['Sendero', 'Ladera', 'Risco', 'Cumbre', 'Alud', 'Titán'],
};
for (const [brand, names] of Object.entries(FRAME_NAMES)) {
  const pal = PAL[brand], bn = BN[brand], slot = brand === 'montaraz' ? 'bici_montana' : 'bici_carretera';
  FRAME_TIERS.forEach(([tier, w, d, mat, rar, price], t) => {
    // dos colores por modelo (el segundo, de otra pareja de la paleta)
    [[t % 6, (t + 1) % 6], [(t + 3) % 6, (t + 1) % 6]].forEach(([a, b], k) => {
      const frame = pal[a][1], c1 = far(frame, pal), c2 = pal[b][1] === frame ? c1 : pal[b][1];
      add([`${brand}-cuadro-${tier}-${slug(pal[a][0])}`, brand, slot, `${bn} ${names[t]} ${pal[a][0]}`, rar, price + k * 100,
        { frame, c1, c2, wh: lum(frame) > 0.55 ? '#1a1b1e' : '#f2f2ee', logo: c1, tubo: { w, d, mat } }]);
    });
  });
}

// Bicis de contrarreloj / triatlón: cuadro de carbono enorme, acoples y manillar de cabra; el ciclista va acoplado
// (postura de models/ciclista_tt_carretera.glb, la pone cartoon.js cuando colors.tt es true)
const TT = { ferrovento: [['Crono', 'epica', 4200, 1.3, 2.5], ['Cronometro', 'legendaria', 6500, 1.5, 3.1]], windkant: [['Pfeil', 'epica', 4500, 1.3, 2.5], ['Zeitjäger', 'legendaria', 7000, 1.5, 3.1]] };
for (const [brand, models] of Object.entries(TT)) {
  const pal = PAL[brand], bn = BN[brand];
  models.forEach(([model, rar, price, w, d], m) => [[m ? 3 : 2, 1], [m ? 0 : 4, 1]].forEach(([a, b], k) => {
    const frame = pal[a][1], c1 = far(frame, pal), c2 = pal[b][1] === frame ? c1 : pal[b][1];
    add([`${brand}-tt-${slug(model)}-${slug(pal[a][0])}`, brand, 'bici_carretera', `${bn} ${model} ${pal[a][0]} (contrarreloj)`, rar, price + k * 200,
      { frame, c1, c2, wh: lum(frame) > 0.55 ? '#1a1b1e' : '#f2f2ee', logo: c1, tubo: { w, d, mat: 'carbono' }, tt: true }]);
  }));
}

// Conmemorativos: 101 km de La Legión (Ronda), en 24 horas. Cinco conjuntos de maillot y culote con textos,
// la bandera de España y un emblema propio (dibujos en kit.js paintArt; coordenadas en metros, ver ART allí).
const EV_SLEEVE = (tc, flag = true, emb = null) => [
  ...(flag ? [{ t: 'flag', u0: -0.16, v0: 0.172, u1: 0.16, v1: 0.214 }] : []),
  emb ? { t: 'emblem', u: 0, v: 0.09, size: 0.11, color: emb } : { t: 'text', s: '101 KM · 24 H', u: 0, v: 0.095, size: 0.034, rot: 90, w: 0.13, color: tc },
];
const EV_THIGH = (txt, tc) => [
  { t: 'text', s: txt, u: 0, v: 0.12, size: 0.05, rot: 90, w: 0.21, color: tc },
  { t: 'flag', u0: -0.27, v0: 0.236, u1: 0.27, v1: 0.258 },
];
const EV_SEAT = (tc) => [{ t: 'flag', u0: -0.06, v0: 0.69, u1: 0.06, v1: 0.75 }, { t: 'text', s: '101', u: 0, v: 0.635, size: 0.05, color: tc }];
const EVENT = [
  ['ronda-naranja', 'Ronda Naranja', { m: '#f28c28', s: '#f28c28', w: '#ffffff', a: '#c60b1e', t: '#1a1a1a', logo: '#1a1a1a', p: { type: 'degradado', c: '#ffd23f' } },
    { front: [{ t: 'text', s: '101 KM', u: 0, v: 0.25, size: 0.085, w: 0.3, color: '#1a1a1a' }, { t: 'text', s: '24 H', u: 0, v: 0.345, size: 0.06, color: '#1a1a1a' },
      { t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.43, size: 0.05, w: 0.28, color: '#ffffff' }],
      back: [{ t: 'emblem', u: 0, v: 0.46, size: 0.16, color: '#1a1a1a' }, { t: 'text', s: '101 KM · 24 H', u: 0, v: 0.34, size: 0.045, w: 0.26, color: '#1a1a1a' }],
      sleeve: EV_SLEEVE('#1a1a1a') },
    { b: '#141517', h: '#c60b1e' }, { thigh: EV_THIGH('LA LEGIÓN', '#f28c28'), back: EV_SEAT('#f28c28') }],
  ['nos-une', 'La Legión nos une', { m: '#14306b', s: '#14306b', w: '#ffffff', a: '#c60b1e', t: '#ffffff', logo: '#ffffff', p: { type: 'cintura', c: '#ffffff', h: 1.22 } },
    { front: [{ t: 'text', s: '101 KM', u: 0, v: 0.24, size: 0.08, w: 0.3, color: '#ffffff' }, { t: 'text', s: '24 H', u: 0, v: 0.33, size: 0.06, color: '#ffc400' },
      { t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.49, size: 0.045, w: 0.3, color: '#14306b' }, { t: 'text', s: 'NOS UNE', u: 0, v: 0.54, size: 0.045, w: 0.3, color: '#14306b' }],
      back: [{ t: 'text', s: 'LA LEGIÓN NOS UNE', u: 0, v: 0.52, size: 0.04, w: 0.3, color: '#14306b' }, { t: 'emblem', u: 0, v: 0.37, size: 0.12, color: '#ffffff' }],
      sleeve: EV_SLEEVE('#14306b') },
    { b: '#14306b', h: '#ffffff' }, { thigh: EV_THIGH('LA LEGIÓN NOS UNE', '#ffffff'), back: EV_SEAT('#ffffff') }],
  ['blanco-emblema', 'Blanco Emblema', { m: '#f7f7f4', s: '#f7f7f4', w: '#f7f7f4', a: '#ffc400', t: '#1a1a1a', logo: '#1a1a1a' },
    { front: [{ t: 'text', s: '101 KM', u: 0, v: 0.25, size: 0.085, w: 0.3, color: '#1a1a1a' }, { t: 'text', s: '24 H', u: 0, v: 0.345, size: 0.06, color: '#c60b1e' },
      { t: 'flag', u0: -0.2, v0: 0.52, u1: 0.2, v1: 0.56 }],
      back: [{ t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.42, size: 0.07, w: 0.3, color: '#1a1a1a' }, { t: 'text', s: '101 KM', u: 0, v: 0.5, size: 0.05, color: '#c60b1e' }],
      sleeve: EV_SLEEVE('#1a1a1a', true, '#1a1a1a') },
    { b: '#141517', h: '#ffc400' }, { thigh: EV_THIGH('101 KM · 24 H', '#ffffff'), back: EV_SEAT('#ffffff') }],
  ['verde-legion', 'Verde Legionario', { m: '#2f3b24', s: '#1b1f17', w: '#2f3b24', a: '#ffc400', t: '#c60b1e', logo: '#ffc400' },
    { front: [{ t: 'text', s: '101', u: 0, v: 0.25, size: 0.12, color: '#ffc400' }, { t: 'text', s: 'KM · 24 H', u: 0, v: 0.355, size: 0.05, w: 0.26, color: '#ffffff' },
      { t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.45, size: 0.045, w: 0.26, color: '#ffc400' }],
      back: [{ t: 'emblem', u: 0, v: 0.4, size: 0.15, color: '#ffc400' }, { t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.52, size: 0.05, w: 0.28, color: '#ffffff' }],
      sleeve: EV_SLEEVE('#ffc400') },
    { b: '#1b1f17', h: '#2f3b24' }, { thigh: EV_THIGH('LA LEGIÓN', '#ffc400'), back: EV_SEAT('#ffc400') }],
  ['negro-oro', 'Negro y Oro', { m: '#121212', s: '#121212', w: '#121212', a: '#c9a24a', t: '#c9a24a', logo: '#c9a24a' },
    { front: [{ t: 'flag', u0: -0.2, v0: 0.15, u1: 0.2, v1: 0.2 }, { t: 'text', s: '101 KM', u: 0, v: 0.28, size: 0.09, w: 0.3, color: '#c9a24a' },
      { t: 'text', s: '24 H · RONDA', u: 0, v: 0.36, size: 0.045, w: 0.26, color: '#ffffff' }],
      back: [{ t: 'text', s: '101', u: 0, v: 0.41, size: 0.13, color: '#c9a24a' }, { t: 'text', s: 'LA LEGIÓN', u: 0, v: 0.52, size: 0.05, w: 0.28, color: '#ffffff' }],
      sleeve: EV_SLEEVE('#c9a24a') },
    { b: '#121212', h: '#c9a24a' }, { thigh: EV_THIGH('LA LEGIÓN', '#c9a24a'), back: EV_SEAT('#c9a24a') }],
];
EVENT.forEach(([id, name, mc, mev, cc, cev], k) => {
  add([`conm-101-${id}`, 'tenax', 'maillot', `Maillot 101 km ${name}`, k === 4 ? 'legendaria' : 'epica', k === 4 ? 4000 : 1800 + k * 100, { ...mc, ev: mev }]);
  add([`conm-101-${id}-culote`, 'tenax', 'culote', `Culote 101 km ${name}`, k === 4 ? 'legendaria' : 'epica', k === 4 ? 2500 : 1200 + k * 50, { ...cc, ev: cev }]);
});

// Ropa de calle (solo en Inicio, con el botón «De calle»): sudaderas, chaquetas y pantalones de chándal de las marcas de ropa
for (const brand of ['tenax', 'velanima', 'solano', 'gelida', 'ruedaloca', 'tobilla', 'calzurro', 'montaraz', 'windkant']) {
  const pal = PAL[brand], bn = BN[brand];
  const pair = (i) => { const c1 = pal[i][1]; return [pal[i][0], c1, far(c1, pal)]; };
  [0, 3].forEach((i, k) => { const [n, c1, c2] = pair(i); add([`${brand}-sudadera-${slug(n)}`, brand, 'calle_arriba', `Sudadera ${bn} ${n}`, 'comun', 250 + k * 50, { tipo: 'sudadera', c1, c2, logo: c2 }]); });
  [2, 1].forEach((i, k) => { const [n, c1, c2] = pair(i); add([`${brand}-chaqueta-${slug(n)}`, brand, 'calle_arriba', `Chaqueta ${bn} ${n}`, k ? 'rara' : 'comun', k ? 600 : 400, { tipo: 'chaqueta', c1, c2, logo: c2 }]); });
  [3, 0].forEach((i, k) => { const [n, c1, c2] = pair(i); add([`${brand}-pantalon-${slug(n)}`, brand, 'calle_abajo', `Pantalón de chándal ${bn} ${n}`, 'comun', 200 + k * 50, { c1, c2 }]); });
}

// Chándales completos (como la hoja del CEO): chaqueta de cuello alto con 2 franjas + jogger a juego, y sudadera con
// capucha + jogger liso. Mismo nombre en las dos piezas para que se encuentren juntas.
const TRACK = [
  ['marino', 'Marino', '#1b2a4a', '#f4f4f2'], ['negro', 'Negro', '#141518', '#f4f4f2'], ['granate', 'Granate', '#5e1622', '#f4f4f2'],
  ['verde', 'Verde botella', '#163d2c', '#f2e9d0'], ['blanco', 'Blanco', '#eeeeea', '#1b2a4a'], ['oliva', 'Oliva', '#4b5320', '#ff6a13'],
];
TRACK.forEach(([id, n, c1, c2], k) => {
  add([`chandal-${id}-chaqueta`, 'tenax', 'calle_arriba', `Chaqueta de chándal ${n}`, k < 2 ? 'rara' : 'epica', k < 2 ? 700 : 1300, { tipo: 'chaqueta', c1, c2, franjas: 2 }]);
  add([`chandal-${id}-pantalon`, 'tenax', 'calle_abajo', `Pantalón de chándal ${n} con franjas`, k < 2 ? 'rara' : 'epica', k < 2 ? 500 : 900, { c1, c2, franjas: 2 }]);
});
const FLEECE = [['gris', 'Gris jaspeado', '#a9abad', '#f4f4f2'], ['arena', 'Arena', '#cfc9b8', '#4b5320'], ['negro', 'Negro', '#1d1e21', '#bdbdbd'],
  ['marino', 'Marino', '#22304f', '#f4f4f2'], ['crema', 'Crema', '#ece6d6', '#8a6b4a'], ['salvia', 'Salvia', '#8a9a6b', '#f4f4f2']];
FLEECE.forEach(([id, n, c1, c2], k) => {
  add([`felpa-${id}-sudadera`, 'tenax', 'calle_arriba', `Sudadera con capucha ${n}`, k < 3 ? 'comun' : 'rara', k < 3 ? 400 : 650, { tipo: 'sudadera', c1, c2 }]);
  add([`felpa-${id}-pantalon`, 'tenax', 'calle_abajo', `Jogger de felpa ${n}`, k < 3 ? 'comun' : 'rara', k < 3 ? 300 : 500, { c1, c2, franjas: 0 }]);
});
// Zapatillas de calle: blancas de serie, y de varias marcas
[['passeri', 'Bianco', '#f7f4ec', '#c9a24a', 600], ['passeri', 'Nero', '#16161a', '#f7f4ec', 600], ['solano', 'Arena', '#e9d8b8', '#2a1f1a', 450],
  ['velanima', 'Marfil', '#efe6d2', '#6d1a2a', 500], ['ruedaloca', 'Rosa', '#ff4f8b', '#ffffff', 350], ['gelida', 'Hielo', '#e8f4fb', '#3d7ea6', 450],
  ['tenax', 'Negras', '#1d1e21', '#f4f4f2', 250], ['tenax', 'Oliva', '#4b5320', '#f1f0ea', 300]].forEach(([brand, n, c1, c2, price]) =>
  add([`${brand}-zapas-calle-${slug(n)}`, brand, 'calle_pies', `Zapatillas de calle ${BN[brand]} ${n}`, price >= 500 ? 'rara' : 'comun', price, { c1, c2 }]));

// Bidones: tres por marca, con los colores de su paleta (el nombre y el escudo van a los lados)
for (const [brand, pal] of Object.entries(PAL)) {
  const bn = BN[brand], dark = [...pal].sort((a, b) => lum(a[1]) - lum(b[1]))[0][1];
  [0, 2, 1].forEach((i, k) => {
    const [n, c] = pal[i], cap = lum(c) > 0.35 ? dark : pal.find((x) => lum(x[1]) > 0.6)?.[1] || '#f2f2ee';
    add([`${brand}-bidon-${slug(n)}`, brand, 'bidon', `Bidón ${bn} ${n}`, 'comun', 80 + k * 40, { b: c, c: cap, logo: far(c, pal) }]);
  });
}

export const ITEMS = RAW.map(([id, brand, slot, name, rarity, price, colors]) => ({ id, brand, slot, name, rarity, price, colors }));
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Colores originales de la equipación TENAX (los de tools/build_rider.py), para las muestras de la tienda
export const DEFAULT_COLORS = {
  maillot: { m: '#4b5320', s: '#3c4419', w: '#f1f0ea', a: '#ff6a13', t: '#141517' },
  culote: { b: '#141517', h: '#3a3c40' },
  guantes: { g: '#1d1f23', ga: '#ff6a13' },
  calcetines: { k: '#f5f5f3', kb: '#ff6a13' },
  casco: { shell: '#f4f4f4', vent: '#151515' },
  gafas: { lens: '#ff4a14', frame: '#17181b' },
  zapatillas: { up: '#e9e9e4', sole: '#151517' },
  bici_carretera: { frame: '#16181c', c1: '#4b5320', c2: '#ff6a13', wh: '#f0f0ee' },
  bici_montana: { frame: '#16181c', c1: '#4b5320', c2: '#ff6a13', wh: '#f0f0ee' },
  ruedas: { depth: 0.03, rim: '#17181b', logo: '#f1f0ea' },
  bidon: { b: '#f4f4f2', c: '#17181b', logo: '#4b5320' },
  calle_arriba: { tipo: 'sudadera', c1: '#cfc9b8', c2: '#4b5320' },
  calle_abajo: { c1: '#5b5e63', c2: '#f1f0ea' },
  calle_pies: { c1: '#f6f6f4', c2: '#e4e4e0' },
};

// Grupos de la tienda (pestañas grandes) y sus huecos
export const GROUPS = [
  { id: 'ropa', name: 'Ropa', slots: ['maillot', 'culote', 'calcetines', 'guantes'] },
  { id: 'equipo', name: 'Equipo', slots: ['casco', 'gafas', 'zapatillas'] },
  { id: 'calle', name: 'Calle', slots: ['calle_arriba', 'calle_abajo', 'calle_pies'] },
  { id: 'conm', name: 'Conmemorativos', slots: ['maillot', 'culote'], ev: true },
  { id: 'bicis', name: 'Bicis', slots: ['bici_carretera', 'bici_montana', 'ruedas', 'bidon'] },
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
  tobilla: 'Calcetines alegres con dibujos: rayas, lunares y cuadros.',
  calzurro: 'Calcetines y ropa de estilo retro, con rayas de toda la vida.',
  cupula: 'Cascos redondos y cómodos para la ciudad, la carretera y el monte.',
  aquilon: 'Cascos aerodinámicos de contrarreloj y de carretera rápida.',
  ventolera: 'Ruedas de carbono de perfil alto: cuanto más perfil, más rápida parece la bici.',
};
export const PATTERN_NAME = { bandas: 'rayas', degradado: 'degradado', diagonal: 'banda diagonal', lunares: 'lunares', pecho: 'franja en el pecho', verticales: 'líneas verticales', chevron: 'uves', cuadros: 'cuadros', cintura: 'banda en la cintura', bicolor: 'dos mitades' };
