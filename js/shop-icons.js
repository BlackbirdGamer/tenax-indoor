// Dibujos planos de cada producto de la tienda (SVG), pintados con sus colores: maillot con su dibujo,
// culote, casco (normal o de contrarreloj), gafas, zapatillas, guantes, calcetines y bicis de carretera y montaña.
import { DEFAULT_COLORS } from './shop-data.js?v=138';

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
  return `<path d="M34 6 L62 6 L62 62 Q62 70 70 74 L84 80 Q92 86 86 92 Q82 96 72 94 L40 88 Q30 86 32 76 L34 60Z" fill="${c.k}" ${line}/>
    <path d="M34 14 L62 14 L62 24 L34 24Z" fill="${c.kb}"/>
    <path d="M34 6 L62 6 L62 10 L34 10Z" fill="${sh(c.k, -0.2)}"/>
    <path d="M72 94 Q76 84 86 82" fill="none" stroke="${c.kb}" stroke-width="4"/>`;
}

function bici(c, mtb) {
  const wr = mtb ? 17 : 18, ty = mtb ? 5 : 3;
  const wheel = (x) => `<circle cx="${x}" cy="66" r="${wr}" fill="none" stroke="#1d1e22" stroke-width="${ty}"/>
    <circle cx="${x}" cy="66" r="${wr - ty / 2 - 1.5}" fill="none" stroke="${c.rim || '#3a3d44'}" stroke-width="${mtb ? 2.5 : 4}"/>
    <circle cx="${x}" cy="66" r="2.5" fill="#6b6e75"/>`;
  const fr = c.frame;
  return `${wheel(22)}${wheel(78)}
    <path d="M22 66 L44 66 L36 38 Z M44 66 L70 36 L36 38" fill="none" stroke="${fr}" stroke-width="${mtb ? 5 : 4}" stroke-linejoin="round"/>
    <path d="M70 36 L78 66" stroke="${fr}" stroke-width="${mtb ? 5 : 3.5}"/>
    <path d="M44 66 L57 51" stroke="${c.c1}" stroke-width="${mtb ? 5 : 4}"/>
    <path d="M36 38 L33 30 M28 29 L40 29" stroke="${c.saddle || '#18191c'}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M70 36 L68 28 L76 27 Q82 28 80 35" fill="none" stroke="${c.tape || '#18191c'}" stroke-width="3" stroke-linecap="round"/>
    <path d="M38 37 L69 35" stroke="${c.c2}" stroke-width="1.8"/>
    <circle cx="44" cy="66" r="4" fill="${c.wh || '#ccc'}" stroke="#333" stroke-width="1"/>`;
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
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${g}</svg>`;
}
