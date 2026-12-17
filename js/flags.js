// Banderas dibujadas (los emojis de bandera no se ven en Windows): simplificadas, para verse bien en pequeño.
// drawFlag(ctx, código, x, y, ancho, alto) y flagImg(código) → <img> para las tablas.
const H = (...c) => ({ h: c }); // franjas horizontales
const V = (...c) => ({ v: c }); // franjas verticales
const NORDIC = (bg, cross, inner) => ({ nordic: [bg, cross, inner] });
const F = {
  ES: { h: ['#c60b1e', '#ffc400', '#ffc400', '#c60b1e'] }, FR: V('#0055a4', '#ffffff', '#ef4135'), IT: V('#009246', '#ffffff', '#ce2b37'),
  DE: H('#000000', '#dd0000', '#ffce00'), NL: H('#ae1c28', '#ffffff', '#21468b'), BE: V('#000000', '#fdda24', '#ef3340'),
  PT: { v: ['#046a38', '#046a38', '#da291c', '#da291c', '#da291c'] }, IE: V('#169b62', '#ffffff', '#ff883e'), CO: { h: ['#fcd116', '#fcd116', '#003893', '#ce1126'] },
  MX: V('#006847', '#ffffff', '#ce1126'), AR: H('#74acdf', '#ffffff', '#74acdf'), AT: H('#ed2939', '#ffffff', '#ed2939'),
  PL: H('#ffffff', '#dc143c'), SI: H('#ffffff', '#0000ff', '#ff0000'), EC: { h: ['#ffd100', '#ffd100', '#034ea2', '#ef3340'] },
  VE: H('#ffcc00', '#00247d', '#cf142b'), DK: NORDIC('#c8102e', '#ffffff'), NO: NORDIC('#ba0c2f', '#ffffff', '#00205b'),
  SE: NORDIC('#006aa7', '#fecc00'), CL: { chile: 1 }, CH: { swiss: 1 }, JP: { japan: 1 }, US: { usa: 1 }, GB: { uk: 1 }, AU: { aus: 1 },
  CA: { canada: 1 }, CZ: { czech: 1 },
};

export function drawFlag(g, code, x, y, w, h) {
  const f = F[code];
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = '#ccc'; g.fillRect(x, y, w, h);
  if (!f) { /* sin bandera: gris */ }
  else if (f.h) f.h.forEach((c, i) => { g.fillStyle = c; g.fillRect(x, y + (h * i) / f.h.length, w, h / f.h.length + 0.5); });
  else if (f.v) f.v.forEach((c, i) => { g.fillStyle = c; g.fillRect(x + (w * i) / f.v.length, y, w / f.v.length + 0.5, h); });
  else if (f.nordic) {
    const [bg, cr, inner] = f.nordic;
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    g.fillStyle = cr; g.fillRect(x + w * 0.28, y, h * 0.28, h); g.fillRect(x, y + h * 0.36, w, h * 0.28);
    if (inner) { g.fillStyle = inner; g.fillRect(x + w * 0.28 + h * 0.07, y, h * 0.14, h); g.fillRect(x, y + h * 0.43, w, h * 0.14); }
  } else if (f.swiss) {
    g.fillStyle = '#da291c'; g.fillRect(x, y, w, h); g.fillStyle = '#fff';
    g.fillRect(x + w / 2 - h * 0.1, y + h * 0.2, h * 0.2, h * 0.6); g.fillRect(x + w / 2 - h * 0.3, y + h * 0.4, h * 0.6, h * 0.2);
  } else if (f.japan) {
    g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.fillStyle = '#bc002d';
    g.beginPath(); g.arc(x + w / 2, y + h / 2, h * 0.3, 0, Math.PI * 2); g.fill();
  } else if (f.usa) {
    for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#fff' : '#b22234'; g.fillRect(x, y + (h * i) / 7, w, h / 7 + 0.5); }
    g.fillStyle = '#3c3b6e'; g.fillRect(x, y, w * 0.42, h * (4 / 7));
  } else if (f.uk || f.aus) {
    const uw = f.aus ? w * 0.5 : w, uh = f.aus ? h * 0.5 : h;
    g.fillStyle = '#012169'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = uh * 0.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + uw, y + uh); g.moveTo(x + uw, y); g.lineTo(x, y + uh); g.stroke();
    g.strokeStyle = '#c8102e'; g.lineWidth = uh * 0.08; g.stroke();
    g.fillStyle = '#fff'; g.fillRect(x + uw / 2 - uh * 0.17, y, uh * 0.34, uh); g.fillRect(x, y + uh * 0.33, uw, uh * 0.34);
    g.fillStyle = '#c8102e'; g.fillRect(x + uw / 2 - uh * 0.1, y, uh * 0.2, uh); g.fillRect(x, y + uh * 0.4, uw, uh * 0.2);
    if (f.aus) { g.fillStyle = '#fff'; for (const [a, b] of [[0.75, 0.3], [0.85, 0.55], [0.7, 0.8], [0.25, 0.75]]) { g.beginPath(); g.arc(x + w * a, y + h * b, h * 0.06, 0, Math.PI * 2); g.fill(); } }
  } else if (f.canada) {
    g.fillStyle = '#d80621'; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.fillRect(x + w * 0.25, y, w * 0.5, h);
    g.fillStyle = '#d80621'; g.beginPath(); g.moveTo(x + w / 2, y + h * 0.2); g.lineTo(x + w * 0.62, y + h * 0.6); g.lineTo(x + w * 0.38, y + h * 0.6); g.fill();
    g.fillRect(x + w / 2 - w * 0.02, y + h * 0.55, w * 0.04, h * 0.22);
  } else if (f.chile) {
    g.fillStyle = '#fff'; g.fillRect(x, y, w, h / 2); g.fillStyle = '#d52b1e'; g.fillRect(x, y + h / 2, w, h / 2);
    g.fillStyle = '#0039a6'; g.fillRect(x, y, w / 3, h / 2);
  } else if (f.czech) {
    g.fillStyle = '#fff'; g.fillRect(x, y, w, h / 2); g.fillStyle = '#d7141a'; g.fillRect(x, y + h / 2, w, h / 2);
    g.fillStyle = '#11457e'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.5, y + h / 2); g.lineTo(x, y + h); g.fill();
  }
  g.restore();
}

const cache = {};
export function flagImg(code) {
  if (!cache[code]) {
    const c = document.createElement('canvas'); c.width = 36; c.height = 24;
    drawFlag(c.getContext('2d'), code, 0, 0, 36, 24);
    cache[code] = c.toDataURL();
  }
  return `<img class="flag" src="${cache[code]}" alt="${code}" width="18" height="12">`;
}
