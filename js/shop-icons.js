// Dibujos planos de cada producto de la tienda (SVG), pintados con sus colores: maillot con su dibujo,
// culote, casco (normal o de contrarreloj), gafas, zapatillas, guantes, calcetines y bicis de carretera y montaña.
import { DEFAULT_COLORS } from './shop-data.js?v=182';

let uid = 0;
const sh = (hex, f) => { // aclara (f > 0) u oscurece (f < 0) un color
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  return '#' + c.map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)).toString(16).padStart(2, '0')).join('');
};
const line = 'stroke="rgba(0,0,0,.28)" stroke-width="1.2" stroke-linejoin="round"';

function jersey(c) {
  const id = 'j' + (++uid);
  const body = 'M34 14 L22 18 L8 34 L18 46 L26 40 L27 90 Q50 94 73 90 L74 40 L82 46 L92 34 L78 18 L66 14 Q50 26 34 14Z';
  const torso = 'M27 30 L27 90 Q50 94 73 90 L73 30 Q50 22 27 30Z';
  let pat = '';
  const p = c.p;
  if (p) {
    if (p.type === 'bandas') for (let y = 34; y < 92; y += 14) pat += `<rect x="20" y="${y}" width="60" height="7" fill="${p.c}"/>`;
    else if (p.type === 'degradado') pat = `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="${p.c}" stop-opacity="0"/><stop offset="1" stop-color="${p.c}"/></linearGradient></defs><rect x="20" y="14" width="60" height="80" fill="url(#${id}g)"/>`;
    else if (p.type === 'diagonal') pat = `<path d="M24 34 L36 22 L80 84 L68 92Z" fill="${p.c}"/>`;
    else if (p.type === 'lunares') for (let y = 34, r = 0; y < 92; y += 11, r++) for (let x = r % 2 ? 31 : 36; x < 74; x += 11) pat += `<circle cx="${x}" cy="${y}" r="3.2" fill="${p.c}"/>`;
    else if (p.type === 'pecho') pat = `<rect x="20" y="14" width="60" height="${p.h >= 1.38 ? 28 : 34}" fill="${p.c}"/>`;
    else if (p.type === 'cintura') pat = `<rect x="20" y="66" width="60" height="30" fill="${p.c}"/>`;
    else if (p.type === 'verticales') for (let x = 30; x < 74; x += 9) pat += `<rect x="${x}" y="14" width="4.5" height="82" fill="${p.c}"/>`;
    else if (p.type === 'chevron') for (let y = 26; y < 100; y += 13) pat += `<path d="M20 ${y} L50 ${y + 14} L80 ${y}" fill="none" stroke="${p.c}" stroke-width="5.5"/>`;
    else if (p.type === 'cuadros') for (let y = 22, r = 0; y < 96; y += 8, r++) for (let x = r % 2 ? 26 : 34; x < 76; x += 16) pat += `<rect x="${x}" y="${y}" width="8" height="8" fill="${p.c}"/>`;
    else if (p.type === 'bicolor') pat = `<rect x="50" y="14" width="30" height="82" fill="${p.c}"/>`;
  }
  return `<defs><clipPath id="${id}"><path d="${torso}"/></clipPath></defs>
    <path d="${body}" fill="${c.w}" ${line}/>
    <path d="${torso}" fill="${c.m}"/>
    <path d="M27 52 L27 90 Q30 91 33 91.5 L33 52Z M73 52 L73 90 Q70 91 67 91.5 L67 52Z" fill="${c.s}"/>
    <g clip-path="url(#${id})">${pat}</g>
    <path d="M8 34 L18 46 L21 43 L11 31Z M92 34 L82 46 L79 43 L89 31Z" fill="${c.a}"/>
    <path d="M34 14 Q50 26 66 14 L63 12 Q50 21 37 12Z" fill="${c.t}"/>
    <path d="M50 22 L50 90" stroke="${c.t}" stroke-width="1.6" opacity=".8"/>
    <circle cx="60" cy="34" r="3.6" fill="${c.logo || c.t}"/>
    <path d="${body}" fill="none" ${line}/>`;
}

function culote(c) {
  return `<path d="M30 8 L40 8 L42 22 L58 22 L60 8 L70 8 L72 30 L80 78 L56 84 L50 50 L44 84 L20 78 L28 30Z" fill="${c.b}" ${line}/>
    <path d="M20 78 L44 84 L43.3 90 L19 84Z M80 78 L56 84 L56.7 90 L81 84Z" fill="${c.h}" ${line}/>
    <path d="M30 8 L40 8 L42 22 M70 8 L60 8 L58 22" fill="none" stroke="${sh(c.b, -0.35)}" stroke-width="2"/>`;
}

function casco(c) {
  if (c.shape === 'urbano') {
    return `<path d="M10 70 Q8 24 50 20 Q92 24 90 70 Q70 66 50 66 Q30 66 10 70Z" fill="${c.shell}" ${line}/>
      <path d="M34 34 L36 40 M50 30 L50 37 M66 34 L64 40" stroke="#16171a" stroke-width="6" stroke-linecap="round"/>
      <path d="M14 60 Q50 50 86 60" fill="none" stroke="${c.vent}" stroke-width="4"/>
      <path d="M10 70 Q30 66 50 66 Q70 66 90 70" fill="none" stroke="#1b1c1f" stroke-width="3"/>
      <path d="M30 68 L40 84 L54 68" fill="none" stroke="#1b1c1f" stroke-width="2"/>`;
  }
  if (c.shape === 'aerocarretera') {
    return `<path d="M12 68 Q10 30 50 24 Q84 22 94 62 Q72 62 50 64 Q30 64 12 68Z" fill="${c.shell}" ${line}/>
      <path d="M30 50 L34 38 M44 46 L46 34 M58 46 L58 34" stroke="#16171a" stroke-width="5" stroke-linecap="round"/>
      <path d="M20 58 Q52 44 88 56" fill="none" stroke="${c.vent}" stroke-width="4"/>
      <path d="M12 68 Q30 64 50 64 Q72 62 94 62" fill="none" stroke="#1b1c1f" stroke-width="3"/>
      <path d="M30 66 L40 84 L54 66" fill="none" stroke="#1b1c1f" stroke-width="2"/>`;
  }
  if (c.shape === 'mtb') {
    return `<path d="M12 72 Q8 26 50 22 Q90 22 90 66 Q70 62 50 64 Q30 66 12 72Z" fill="${c.shell}" ${line}/>
      <path d="M58 30 L66 46 M70 32 L76 46 M46 30 L54 46" stroke="#16171a" stroke-width="5" stroke-linecap="round"/>
      <path d="M62 60 Q80 56 98 60 L96 66 Q80 62 64 66Z" fill="${c.vent}" ${line}/>
      <path d="M12 72 Q30 66 50 64 Q70 62 90 66" fill="none" stroke="#1b1c1f" stroke-width="3"/>
      <path d="M30 68 L40 86 L54 66" fill="none" stroke="#1b1c1f" stroke-width="2"/>`;
  }
  if (c.shape === 'ligero') {
    let v = '';
    for (let k = 0; k < 8; k++) { const x = 20 + k * 9; v += `<path d="M${x} ${56 - Math.abs(k - 3.5) * 2} L${x + 3} ${32 + Math.abs(k - 3.5) * 3}" stroke="#16171a" stroke-width="4" stroke-linecap="round"/>`; }
    return `<path d="M12 66 Q10 30 52 24 Q90 24 90 66 Q70 60 50 62 Q30 62 12 66Z" fill="${c.shell}" ${line}/>
      <path d="M16 58 Q50 46 88 56" fill="none" stroke="${c.vent}" stroke-width="3.5"/>${v}
      <path d="M12 66 Q30 62 50 62 Q70 60 90 66" fill="none" stroke="#1b1c1f" stroke-width="3"/>
      <path d="M30 64 L40 82 L54 64" fill="none" stroke="#1b1c1f" stroke-width="2"/>`;
  }
  if (c.shape === 'aero') {
    return `<path d="M14 66 Q12 30 46 26 Q74 24 94 58 Q80 66 52 68 Z" fill="${c.shell}" ${line}/>
      <path d="M22 46 Q44 34 70 40" fill="none" stroke="${c.vent}" stroke-width="5" stroke-linecap="round"/>
      <path d="M14 66 Q16 58 24 56" fill="none" stroke="${sh(c.shell, -0.4)}" stroke-width="3"/>
      <path d="M12 62 Q30 70 52 68" fill="none" stroke="#1b1c1f" stroke-width="3"/>`;
  }
  let vents = '';
  for (const [x1, y1, x2, y2] of [[30, 52, 36, 34], [42, 50, 46, 30], [54, 50, 56, 30], [66, 52, 66, 34], [76, 56, 74, 42]]) {
    vents += `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="#16171a" stroke-width="5.5" stroke-linecap="round"/>`;
  }
  return `<path d="M12 68 Q10 28 52 22 Q90 22 90 68 Q70 62 50 64 Q30 64 12 68Z" fill="${c.shell}" ${line}/>
    <path d="M18 56 Q50 38 86 56" fill="none" stroke="${c.vent}" stroke-width="5"/>
    ${vents}
    <path d="M12 68 Q30 64 50 64 Q70 62 90 68" fill="none" stroke="#1b1c1f" stroke-width="3"/>
    <path d="M30 66 L40 84 L54 66" fill="none" stroke="#1b1c1f" stroke-width="2"/>`;
}

function gafas(c) {
  const id = 'g' + (++uid);
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sh(c.lens, 0.55)}"/><stop offset=".35" stop-color="${c.lens}"/><stop offset="1" stop-color="${sh(c.lens, -0.45)}"/></linearGradient></defs>
    <path d="M8 40 Q8 30 20 30 L80 30 Q92 30 92 40 Q92 66 74 68 L60 68 Q54 68 52 58 Q50 52 48 58 Q46 68 40 68 L26 68 Q8 66 8 40Z" fill="url(#${id})" ${line}/>
    <path d="M10 31 Q50 25 90 31" fill="none" stroke="${c.frame}" stroke-width="5" stroke-linecap="round"/>
    <path d="M22 38 Q34 34 44 38" fill="none" stroke="#fff" stroke-width="2.5" opacity=".55" stroke-linecap="round"/>`;
}

function zapatillas(c) {
  return `<path d="M8 72 L8 58 Q10 46 24 44 L44 40 Q54 30 62 36 L70 46 Q84 52 92 62 L92 72Z" fill="${c.up}" ${line}/>
    <path d="M6 72 L94 72 L94 78 Q50 82 6 80Z" fill="${c.sole}" ${line}/>
    <path d="M40 46 L62 58 M46 42 L66 54 M34 50 L56 62" stroke="${sh(c.up, -0.3)}" stroke-width="3" stroke-linecap="round"/>
    <path d="M14 60 Q30 58 40 66" fill="none" stroke="${sh(c.up, 0.35)}" stroke-width="2"/>`;
}

function guantes(c) {
  return `<path d="M26 92 L26 62 L18 44 Q16 36 22 36 L32 50 L32 22 Q32 16 38 16 Q43 16 43 22 L44 44 L46 14 Q46 8 52 8 Q57 8 57 14 L58 44 L60 18 Q61 12 66 12 Q71 12 71 18 L70 50 L72 34 Q73 28 78 29 Q82 30 81 36 L78 64 L74 92Z" fill="${c.g}" ${line}/>
    <path d="M26 80 L74 80 L74 92 L26 92Z" fill="${c.ga}"/>
    <path d="M32 50 L32 62 M44 44 L44 58 M58 44 L58 58" stroke="${sh(c.g, -0.35)}" stroke-width="2"/>`;
}

function calcetines(c) {
  const id = 's' + (++uid), body = 'M34 6 L62 6 L62 62 Q62 70 70 74 L84 80 Q92 86 86 92 Q82 96 72 94 L40 88 Q30 86 32 76 L34 60Z';
  let pat = '';
  const p = c.p;
  if (p) {
    if (p.type === 'bandas') for (let y = 30; y < 96; y += 10) pat += `<rect x="20" y="${y}" width="80" height="5" fill="${p.c}"/>`;
    else if (p.type === 'lunares') for (let y = 32, r = 0; y < 96; y += 9, r++) for (let x = r % 2 ? 34 : 39; x < 92; x += 10) pat += `<circle cx="${x}" cy="${y}" r="2.6" fill="${p.c}"/>`;
    else if (p.type === 'degradado') pat = `<defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset=".3" stop-color="${p.c}" stop-opacity="0"/><stop offset="1" stop-color="${p.c}"/></linearGradient></defs><rect x="20" y="0" width="80" height="100" fill="url(#${id}g)"/>`;
    else if (p.type === 'cuadros') for (let y = 28, r = 0; y < 96; y += 7, r++) for (let x = r % 2 ? 30 : 37; x < 92; x += 14) pat += `<rect x="${x}" y="${y}" width="7" height="7" fill="${p.c}"/>`;
    else if (p.type === 'chevron') for (let y = 28; y < 100; y += 11) pat += `<path d="M30 ${y} L48 ${y + 9} L66 ${y}" fill="none" stroke="${p.c}" stroke-width="4"/>`;
  }
  return `<defs><clipPath id="${id}"><path d="${body}"/></clipPath></defs><path d="${body}" fill="${c.k}" ${line}/><g clip-path="url(#${id})">${pat}</g>
    <path d="M34 14 L62 14 L62 24 L34 24Z" fill="${c.kb}"/>
    <path d="M34 6 L62 6 L62 10 L34 10Z" fill="${sh(c.k, -0.2)}"/>
    <path d="M72 94 Q76 84 86 82" fill="none" stroke="${c.kb}" stroke-width="4"/>`;
}

function bici(c, mtb) {
  const wr = mtb ? 17 : 18, ty = mtb ? 5 : 3;
  const wheel = (x) => `<circle cx="${x}" cy="66" r="${wr}" fill="none" stroke="#1d1e22" stroke-width="${ty}"/>
    <circle cx="${x}" cy="66" r="${wr - ty / 2 - 1.5}" fill="none" stroke="${c.rim || '#3a3d44'}" stroke-width="${mtb ? 2.5 : 4}"/>
    <circle cx="${x}" cy="66" r="2.5" fill="#6b6e75"/>`;
  const fr = c.frame, tb = c.tubo || { w: 0.85, d: 0.85 }, k = Math.max(0.7, tb.d || 1); // tubos más gordos cuanto más nivel
  const sw = (mtb ? 5 : 4) * k, gl = tb.mat === 'carbono' ? `<path d="M46 62 L66 39" stroke="#fff" stroke-opacity=".28" stroke-width="${Math.max(1, sw * 0.25)}" stroke-linecap="round"/>` : '';
  return `${wheel(22)}${wheel(78)}
    <path d="M22 66 L44 66 L36 38 Z M44 66 L70 36 L36 38" fill="none" stroke="${fr}" stroke-width="${sw}" stroke-linejoin="round"/>
    <path d="M70 36 L78 66" stroke="${fr}" stroke-width="${(mtb ? 5 : 3.5) * Math.sqrt(k)}"/>
    <path d="M44 66 L57 51" stroke="${c.c1}" stroke-width="${Math.min(sw, 7)}"/>${gl}
    <path d="M36 38 L33 30 M28 29 L40 29" stroke="${c.saddle || '#18191c'}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M70 36 L68 28 L76 27 Q82 28 80 35" fill="none" stroke="${c.tape || '#18191c'}" stroke-width="3" stroke-linecap="round"/>
    <path d="M38 37 L69 35" stroke="${c.c2}" stroke-width="1.8"/>
    <circle cx="44" cy="66" r="4" fill="${c.wh || '#ccc'}" stroke="#333" stroke-width="1"/>`;
}

function ruedas(c) {
  const R = 40, d = Math.max(4, c.depth * 260), cx = 50, cy = 50;
  let spokes = '';
  if (!c.disc) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; spokes += `<path d="M${cx} ${cy} L${(cx + Math.cos(a) * (R - d)).toFixed(1)} ${(cy + Math.sin(a) * (R - d)).toFixed(1)}" stroke="#8d9097" stroke-width="1.2"/>`; }
  return `<circle cx="${cx}" cy="${cy}" r="${R + 3}" fill="none" stroke="#1d1e22" stroke-width="5"/>
    ${c.disc ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${c.rim}"/>` : `<circle cx="${cx}" cy="${cy}" r="${R - d / 2}" fill="none" stroke="${c.rim}" stroke-width="${d}"/>`}
    ${spokes}
    <path d="M${cx - 16} ${cy - R + d / 2 + 1} L${cx + 16} ${cy - R + d / 2 + 1}" stroke="${c.logo}" stroke-width="${Math.min(5, d * 0.45)}" stroke-linecap="round" opacity=".95"/>
    <circle cx="${cx}" cy="${cy}" r="5" fill="#6b6e75"/>`;
}

function bidon(c) {
  return `<path d="M36 34 Q36 28 42 28 L58 28 Q64 28 64 34 L64 84 Q64 90 58 90 L42 90 Q36 90 36 84 Z" fill="${c.b}" stroke="#2a2b2f" stroke-width="1.2"/>
    <path d="M38 34 L38 22 Q38 18 42 18 L58 18 Q62 18 62 22 L62 34 Z" fill="${c.c}"/><rect x="46" y="9" width="8" height="10" rx="2" fill="${c.c}"/>
    <path d="M38 50 L62 50 M38 76 L62 76" stroke="#000" stroke-opacity=".12" stroke-width="2"/>
    <rect x="44" y="56" width="12" height="16" rx="3" fill="${c.logo}" opacity=".9"/>`;
}

function calleArriba(c) {
  const ch = c.tipo === 'chaqueta';
  return `<path d="M30 26 L42 20 Q50 26 58 20 L70 26 L86 50 L76 56 L68 44 L68 86 L32 86 L32 44 L24 56 L14 50 Z" fill="${c.c1}" stroke="#2a2b2f" stroke-width="1.2" stroke-linejoin="round"/>
    ${ch ? `<path d="M50 24 L50 86" stroke="${c.c2}" stroke-width="2.5"/><path d="M42 20 Q50 30 58 20 L58 16 Q50 22 42 16 Z" fill="${c.c2}"/>`
      : `<path d="M40 22 Q50 40 60 22 Q58 12 50 12 Q42 12 40 22 Z" fill="${c.c1}" stroke="#2a2b2f" stroke-width="1"/><path d="M38 66 L62 66 L60 78 L40 78 Z" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="1.5"/>`}
    <path d="M32 82 L68 82 L68 86 L32 86 Z M14 50 L24 56 M86 50 L76 56" stroke="${c.c2}" stroke-width="3" fill="${c.c2}"/>`;
}
function calleAbajo(c) {
  return `<path d="M34 14 L66 14 L70 88 L55 88 L50 40 L45 88 L30 88 Z" fill="${c.c1}" stroke="#2a2b2f" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M34 14 L66 14 L66 20 L34 20 Z" fill="${c.c1}" stroke="#000" stroke-opacity=".2"/>
    ${(c.franjas ?? 2) ? `<path d="M33 22 L31 86 M67 22 L69 86${(c.franjas ?? 2) > 1 ? ' M37 22 L35 86 M63 22 L65 86' : ''}" stroke="${c.c2}" stroke-width="2"/>` : ''}`;
}

function callePies(c) {
  return `<path d="M14 62 Q16 46 30 44 L44 42 Q52 52 66 54 L84 58 Q90 60 90 68 L90 72 L14 72 Z" fill="${c.c1}" stroke="#2a2b2f" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M12 72 L92 72 L92 78 Q92 80 88 80 L16 80 Q12 80 12 76 Z" fill="${c.c2}" stroke="#2a2b2f" stroke-width="1"/>
    <path d="M40 48 L48 56 M44 45 L52 53 M48 43 L56 51" stroke="#000" stroke-opacity=".3" stroke-width="1.5"/>`;
}

export function itemIcon(it) {
  const c = { ...(DEFAULT_COLORS[it.slot] || {}), ...(it.colors || {}) };
  let g = '';
  switch (it.slot) {
    case 'maillot': g = jersey(c); break;
    case 'culote': g = culote(c); break;
    case 'casco': g = casco(c); break;
    case 'gafas': g = gafas(c); break;
    case 'zapatillas': g = zapatillas(c); break;
    case 'guantes': g = guantes(c); break;
    case 'calcetines': g = calcetines(c); break;
    case 'bici_carretera': g = bici(c, false); break;
    case 'bici_montana': g = bici(c, true); break;
    case 'ruedas': g = ruedas(c); break;
    case 'bidon': g = bidon(c); break;
    case 'calle_arriba': g = calleArriba(c); break;
    case 'calle_abajo': g = calleAbajo(c); break;
    case 'calle_pies': g = callePies(c); break;
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${g}</svg>`;
}
