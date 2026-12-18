// Tienda: puntos TENAX, compras y lo equipado (todo en este dispositivo), y su pantalla con vista previa 3D.
import { history } from './store.js?v=191';
import { achvPoints } from './achievements.js?v=191';
import { BRANDS } from './shop-brands.js?v=191';
import { ITEMS, ITEM, SLOTS, RARITY, DEFAULT_COLORS, GROUPS, BRAND_INFO, PATTERN_NAME } from './shop-data.js?v=191';
import { itemIcon } from './shop-icons.js?v=191';
import { streetOn, streetLook, dressStreet } from './street.js?v=191';

const KEY = 'rodillo3d.shop';
export const WELCOME_POINTS = 300;
const BRAND = Object.fromEntries(BRANDS.map((b) => [b.id, b]));

// ---------- estado ----------
export function shopState() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* nada */ }
  return { owned: [], equip: {}, spent: 0, ...s };
}
function saveState(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
export function setShopState(s) { if (s) saveState({ owned: [], equip: {}, spent: 0, ...s }); }

// Puntos: 1 por km y 1 por cada 10 m de desnivel de cada sesión (también las importadas), más el regalo de bienvenida.
// Y los logros y trofeos ya recogidos (js/achievements.js).
export function pointsEarned() {
  let p = WELCOME_POINTS + achvPoints();
  for (const x of history()) p += Math.floor((x.km || 0) + (x.ascent || 0) / 10);
  return p;
}
export function points() { return Math.max(0, pointsEarned() - shopState().spent); }
export const pointsFor = (km, ascent) => Math.floor((km || 0) + (ascent || 0) / 10);

const owns = (s, it) => it.price === 0 || s.owned.includes(it.id);
export function equipped() {
  const s = shopState();
  const eq = {};
  for (const sl of SLOTS) {
    const id = s.equip[sl.id];
    eq[sl.id] = id && ITEM[id] && owns(s, ITEM[id]) ? id : ITEMS.find((i) => i.slot === sl.id && i.price === 0)?.id;
  }
  return eq;
}

// La bici que sale en Inicio junto al ciclista: la última que se compró o equipó en la tienda. Si nunca se ha tocado
// ninguna, la que no sea de serie; si las dos son de serie, la del tipo de bici de los ajustes (fallback).
function markBike(s, it) { if (it.slot === 'bici_carretera' || it.slot === 'bici_montana') s.lastBike = it.slot === 'bici_montana' ? 'montana' : 'carretera'; }
export function homeBikeKind(fallback = 'carretera') {
  const s = shopState();
  if (s.lastBike === 'carretera' || s.lastBike === 'montana') return s.lastBike;
  const eq = equipped(), def = (sl) => ITEMS.find((i) => i.slot === sl && i.price === 0)?.id;
  const road = eq.bici_carretera !== def('bici_carretera'), mtb = eq.bici_montana !== def('bici_montana');
  if (road && !mtb) return 'carretera';
  if (mtb && !road) return 'montana';
  return fallback;
}

// ---------- pantalla ----------
// Como un garaje: arriba los grupos (Ropa, Equipo, Bicis), debajo una pestaña por prenda; a la izquierda el ciclista
// en 3D y la ficha del producto elegido; a la derecha la cuadrícula con el dibujo de cada producto en sus colores.
const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('es-ES');
const SLOT_NAME = Object.fromEntries(SLOTS.map((s) => [s.id, s.name]));
const ONE = { maillot: 'Maillot', culote: 'Culote', casco: 'Casco', gafas: 'Gafas', zapatillas: 'Zapatillas', guantes: 'Guantes', calcetines: 'Calcetines', bici_carretera: 'Bici de carretera', bici_montana: 'Bici de montaña', ruedas: 'Ruedas', bidon: 'Bidón', calle_arriba: 'Ropa de calle', calle_abajo: 'Pantalón de calle', calle_pies: 'Zapatillas de calle' };
const RANK = { comun: 0, rara: 1, epica: 2, legendaria: 3 };
const ORDER = Object.fromEntries(ITEMS.map((it, i) => [it.id, i]));
let group = 'ropa';
let slot = 'maillot';
let brandF = '', showF = '', sortF = 'price';
let limit = 36; // tarjetas que se ven (botón «Ver más»)
let sel = null; // producto elegido (se prueba sin comprar)
let confirmId = null;
let preview = null;

// las prendas conmemorativas (colors.ev) solo salen en su apartado
const inGroup = (it, g) => !!it.colors?.ev === !!g?.ev;
const groupOf = (sl) => GROUPS.find((g) => g.slots.includes(sl)) || GROUPS[0];

export function initShop() {
  $('shop-groups').innerHTML = GROUPS.map((g) => `<button role="tab" data-group="${g.id}">${g.name}</button>`).join('');
  $('shop-groups').addEventListener('click', (e) => {
    const b = e.target.closest('[data-group]');
    if (!b) return;
    limit = 36; group = b.dataset.group; slot = GROUPS.find((g) => g.id === group).slots[0];
    sel = null; confirmId = null; $('shop-msg').textContent = '';
    renderShop();
  });
  $('shop-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    slot = b.dataset.slot; limit = 36; sel = null; confirmId = null; $('shop-msg').textContent = '';
    renderShop();
  });
  $('shop-brand').innerHTML = '<option value="">Todas</option>' + BRANDS.map((b) => `<option value="${b.id}">${b.name}</option>`).join('');
  $('shop-brand').addEventListener('change', (e) => { brandF = e.target.value; limit = 36; renderShop(); });
  $('shop-show').addEventListener('change', (e) => { showF = e.target.value; limit = 36; renderShop(); });
  $('shop-sort').addEventListener('change', (e) => { sortF = e.target.value; limit = 36; renderShop(); });
  $('shop-grid').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-item]')) e.target.click(); });
  $('shop-grid').addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { limit += 36; return renderShop(); }
    const card = e.target.closest('[data-item]');
    if (!card) return;
    sel = sel === card.dataset.item ? null : card.dataset.item; confirmId = null;
    $('shop-msg').textContent = '';
    renderShop();
  });
  $('shop-detail').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const it = ITEM[e.target.closest('[data-id]')?.dataset.id];
    if (!act || !it) return;
    const s = shopState();
    if (act === 'buy') {
      if (confirmId !== it.id) { confirmId = it.id; sel = it.id; return renderShop(); }
      if (points() < it.price) return renderShop();
      if (!s.owned.includes(it.id)) { s.owned.push(it.id); s.spent += it.price; }
      s.equip[it.slot] = it.id; markBike(s, it); saveState(s);
      confirmId = null; sel = null;
      $('shop-msg').textContent = `¡Comprado! ${it.name} ya está equipado.`;
    } else if (act === 'equip') {
      s.equip[it.slot] = it.id; markBike(s, it); saveState(s); sel = null; confirmId = null;
      $('shop-msg').textContent = `${it.name} equipado.`;
    } else if (act === 'cancel') {
      confirmId = null;
    } else if (act === 'undo') {
      sel = null; confirmId = null;
    }
    renderShop();
  });
}

function swatches(it) {
  const c = it.colors || DEFAULT_COLORS[it.slot] || {};
  const vals = Object.entries(c).filter(([k, v]) => k !== 'logo' && typeof v === 'string' && v[0] === '#').map(([, v]) => v);
  if (c.p?.c) vals.splice(1, 0, c.p.c); // color del dibujo del maillot
  return [...new Set(vals)].slice(0, 5).map((h) => `<i style="background:${h}"></i>`).join('');
}

function sorter(a, b) {
  switch (sortF) {
    case '-price': return b.price - a.price || ORDER[a.id] - ORDER[b.id];
    case 'rarity': return RANK[b.rarity] - RANK[a.rarity] || a.price - b.price;
    case 'name': return a.name.localeCompare(b.name, 'es');
    case 'brand': return BRAND[a.brand].name.localeCompare(BRAND[b.brand].name, 'es') || a.price - b.price;
    default: return a.price - b.price || ORDER[a.id] - ORDER[b.id];
  }
}

function describe(it) {
  const c = it.colors || {};
  const bits = [BRAND_INFO[it.brand] || ''];
  if (c.ev) bits.push('Edición conmemorativa de los 101 km de La Legión, en Ronda: 101 km en 24 horas, con la bandera de España.');
  if (c.p) bits.push(`Dibujo de ${PATTERN_NAME[c.p.type] || c.p.type}.`);
  else if (it.slot === 'maillot' && c.m && c.m === c.s && c.m === c.w) bits.push('Liso, de un solo color.');
  const SHP = { aero: 'Casco de contrarreloj: carcasa lisa y cola larga.', aerocarretera: 'Casco aero de carretera: pocas rejillas y cola corta.',
    ligero: 'Casco de escalador: ligero y con muchas rejillas.', urbano: 'Casco de ciudad: redondo y que cubre más la nuca.', mtb: 'Casco de montaña con visera.' };
  if (SHP[c.shape]) bits.push(SHP[c.shape]);
  if (it.slot === 'casco' && c.size && c.size !== 1) bits.push(c.size > 1 ? 'Talla grande.' : 'Talla compacta.');
  if (it.slot === 'ruedas') bits.push(c.disc ? `Rueda delantera de ${Math.round(c.depth * 1000)} mm y trasera de disco.` : `Llanta de carbono de ${Math.round((c.depth || 0.03) * 1000)} mm de perfil${it.price ? '' : ' (las de serie)'}. Llevan el nombre de la marca.`);
  if (it.slot.startsWith('calle_')) bits.push('Ropa de calle para la pantalla de Inicio: pulsa «De calle» bajo el ciclista. En ruta siempre vas con maillot y culote.');
  if (it.slot === 'bidon') bits.push('Bidón de la bici con el escudo y el nombre de la marca a cada lado.');
  if (it.slot.startsWith('bici')) {
    const t = c.tubo || { w: 0.85, d: 0.85, mat: 'alu' };
    const mat = { alu: 'aluminio', acero: 'acero', carbono: 'carbono' }[t.mat] || 'aluminio';
    const lvl = t.d >= 2.8 ? 'una auténtica bestia: tubos de carbono enormes' : t.d >= 2.1 ? 'cuadro aero de tubos muy anchos' : t.d >= 1.6 ? 'tubos anchos de competición'
      : t.d >= 1.3 ? 'tubos más gruesos que los de serie' : t.d > 0.9 ? 'tubos normales' : 'tubos finos, la más sencilla';
    bits.push(`Cuadro de ${mat}, ${lvl}.`);
    if (c.tt) bits.push('De contrarreloj y triatlón: acoples, manillar de cabra y sillín adelantado. Con ella vas acoplado.');
    bits.push('Lleva el nombre de la marca en el cuadro y en las ruedas.');
  }
  else if (it.slot === 'maillot') bits.push('Con el símbolo de la marca en el pecho y su nombre en la espalda.');
  return bits.join(' ');
}

function renderDetail(s, eq, pts) {
  const it = ITEM[sel] || ITEM[eq[slot]];
  if (!it) { $('shop-detail').innerHTML = ''; return; }
  const br = BRAND[it.brand];
  const have = owns(s, it), on = eq[it.slot] === it.id;
  let act;
  if (on) act = '<span class="sh-on">✓ Equipado</span>';
  else if (have) act = '<button data-act="equip" class="go">Equipar</button>';
  else if (confirmId === it.id) {
    act = pts >= it.price
      ? `<button data-act="buy" class="buy ok">Confirmar compra: ${fmt(it.price)} pts</button><button data-act="cancel" class="ghost">No</button>`
      : `<span class="sh-need">Te faltan ${fmt(it.price - pts)} pts</span><button data-act="cancel" class="ghost">Vale</button>`;
  } else act = `<button data-act="buy" class="buy">Comprar · ${fmt(it.price)} pts</button>`;
  if (sel && !on) act += '<button data-act="undo" class="ghost">Quitar prueba</button>';
  $('shop-detail').innerHTML = `<div class="sh-dt" data-id="${it.id}">
    <div class="sh-dt-top"><span class="sh-logo">${br.svg}</span>
      <span class="sh-tx"><small>${br.name} · ${ONE[it.slot]}</small><b>${it.name}</b></span>
      <em class="rar r-${it.rarity}">${RARITY[it.rarity].name}</em></div>
    <p class="sh-desc">${sel && !on ? '<b>Probando.</b> ' : ''}${describe(it)}</p>
    <div class="sh-dt-bot"><span class="sh-sw">${swatches(it)}</span><span class="sh-act">${act}</span></div></div>`;
}

export function renderShop() {
  const s = shopState();
  const pts = points();
  const eq = equipped();
  $('shop-points').textContent = fmt(pts);
  if (!GROUPS.find((x) => x.id === group)?.slots.includes(slot)) group = groupOf(slot).id;
  for (const b of $('shop-groups').children) b.setAttribute('aria-selected', b.dataset.group === group);
  const g = GROUPS.find((x) => x.id === group);
  $('shop-tabs').innerHTML = g.slots.map((sl) => {
    const all = ITEMS.filter((i) => i.slot === sl && inGroup(i, g)), mine = all.filter((i) => owns(s, i)).length;
    return `<button data-slot="${sl}" aria-pressed="${sl === slot}">${SLOT_NAME[sl]} <small>${mine}/${all.length}</small></button>`;
  }).join('');
  const list = ITEMS.filter((i) => i.slot === slot && inGroup(i, g) && (!brandF || i.brand === brandF)
    && (!showF || (showF === 'mine' ? owns(s, i) : !owns(s, i)))).sort(sorter);
  $('shop-empty').hidden = list.length > 0;
  $('shop-empty').textContent = showF === 'buy' ? '¡Ya lo tienes todo de este tipo!' : 'No hay productos con estos filtros. Prueba con otra marca o con «Todas».';
  const shown = list.slice(0, limit);
  $('shop-grid').innerHTML = shown.map((it) => {
    const br = BRAND[it.brand];
    const have = owns(s, it), on = eq[it.slot] === it.id;
    const tag = on ? '<span class="sh-tag on">✓ Equipado</span>' : have ? '<span class="sh-tag own">Tuyo</span>'
      : `<span class="sh-tag pr${pts < it.price ? ' far' : ''}">${fmt(it.price)} pts</span>`;
    return `<div class="sh-card r-b-${it.rarity}${sel === it.id ? ' try' : ''}${on ? ' on' : ''}${have ? '' : ' lock'}" data-item="${it.id}" role="button" tabindex="0" aria-label="${it.name}">
      <span class="sh-ico">${itemIcon(it)}<span class="sh-mini">${br.svg}</span></span>
      <span class="sh-nm"><small>${br.name}</small><b>${it.name}</b></span>
      ${tag}</div>`;
  }).join('');
  if (list.length > shown.length) $('shop-grid').insertAdjacentHTML('beforeend', `<button type="button" class="ghost sh-more" data-more="1">Ver más (${fmt(list.length - shown.length)})</button>`);
  renderDetail(s, eq, pts);
  const look = { ...eq };
  if (sel) look[ITEM[sel].slot] = sel;
  const kind = slot === 'bici_montana' ? 'montana' : slot === 'bici_carretera' ? 'carretera' : (preview?.kind || 'carretera');
  showPreview(look, kind, slot);
}

// ---------- vista previa 3D (three.js, solo mientras la tienda está abierta) ----------
async function showPreview(look, kind, focus) {
  const box = $('shop-3d');
  try {
    if (!preview) preview = await makePreview(box);
    preview.focus?.(focus);
    await preview.show(look, kind, focus?.startsWith?.('calle_'));
  } catch (e) {
    console.warn('Vista previa de la tienda', e);
    box.classList.add('fail');
  }
}
export function stopShopPreview() { preview?.stop(); }
// Al empezar a pedalear se libera su lienzo WebGL y sus modelos: en el iPhone la vista 3D de la ruta necesita esa memoria.
// Al volver a verse se crea de nuevo.
export function releaseShopPreview() { try { preview?.release(); } catch (e) { /* nada */ } preview = null; }

async function makePreview(box) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { RIDER_PARAMS } = await import('./rider-params.js?v=191');
  const { applyKit } = await import('./kit.js?v=191');
  const ac = new AbortController(); // para quitar sus escuchas al liberarlo
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f70, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 4, 3); scene.add(sun);
  const back = new THREE.DirectionalLight(0xffffff, 0.8); back.position.set(-3, 2, -2); scene.add(back);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.15, 48), new THREE.MeshBasicMaterial({ color: 0x4b5320, transparent: true, opacity: 0.08 }));
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  // encuadre según lo que se mira: cabeza para cascos y gafas, pies para zapatillas y calcetines
  const VIEWS = { all: [0, 1.25, 4.6, 0.72], street: [0, 1.05, 4.3, 0.92], head: [0, 1.55, 2.5, 1.25], feet: [0, 0.75, 2.7, 0.4] };
  const camNow = [...VIEWS.all], camTo = [...VIEWS.all];
  const place = () => { cam.position.set(camNow[0], camNow[1], camNow[2]); cam.lookAt(0, camNow[3], 0); };
  place();
  const turn = new THREE.Group(); scene.add(turn);
  const models = {};
  let cur = null, raf = 0, last = 0, ang = 0.9, drag = null;
  const loader = new GLTFLoader();
  async function get(kind) {
    if (!models[kind]) {
      models[kind] = loader.loadAsync(`models/${RIDER_PARAMS[kind].model}?v=${RIDER_PARAMS[kind].v}`).then((gl) => {
        const m = gl.scene;
        m.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
        if (gl.animations.length) { // pose de pedaleo fija
          const mix = new THREE.AnimationMixer(m);
          const acts = gl.animations.map((c) => { const a = mix.clipAction(c); a.play(); return a; });
          mix.setTime(0.25);
          m.userData.pose = { mix, acts, tt: null };
        }
        return m;
      });
    }
    return models[kind];
  }
  // bici de contrarreloj: el ciclista va acoplado (postura del DEPARTAMENTO de Diseño, models/ciclista_tt_*.glb)
  // postura: 'tt' acoplado en la bici de contrarreloj (DEPARTAMENTO de Diseño, models/ciclista_tt_*.glb),
  // 'menu' de pie junto a la bici como en Inicio (para ver la ropa de calle), o pedaleando normal
  async function setPose(m, kind, mode) {
    const ps = m.userData.pose, P = RIDER_PARAMS[kind];
    if (!ps || !P) return;
    ps.x ||= {};
    const file = { tt: P.ttV && `models/ciclista_tt_${kind}.glb?v=${P.ttV}`, menu: `models/ciclista_menu_${kind}.glb?v=${P.menuV || 1}` }[mode];
    if (file && !ps.x[mode]) {
      try {
        const g = await loader.loadAsync(file);
        const clip = g.animations.find((a) => a.name === mode) || g.animations[0];
        if (clip) ps.x[mode] = ps.mix.clipAction(clip);
      } catch (e) { console.warn('Sin postura', mode, e); }
    }
    const on = ps.x[mode];
    for (const [k, a] of Object.entries(ps.x)) { a.play(); a.setEffectiveWeight(k === mode ? 1 : 0); }
    for (const a of ps.acts) a.setEffectiveWeight(on ? 0 : 1);
    ps.mix.setTime(0.25);
  }
  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(box);
  box.addEventListener('pointerdown', (e) => { drag = e.clientX; box.setPointerCapture(e.pointerId); }, { signal: ac.signal });
  box.addEventListener('pointermove', (e) => { if (drag != null) { ang += (e.clientX - drag) * 0.01; drag = e.clientX; } }, { signal: ac.signal });
  box.addEventListener('pointerup', () => { drag = null; }, { signal: ac.signal });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!box.isConnected || box.offsetParent === null) { stop(); return; }
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t;
    if (drag == null && !reduce) ang += dt * 0.35;
    turn.rotation.y = ang;
    const k = reduce ? 1 : Math.min(1, dt * 4);
    for (let i = 0; i < 4; i++) camNow[i] += (camTo[i] - camNow[i]) * k;
    place();
    renderer.render(scene, cam);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  return {
    get kind() { return cur?.kind; },
    focus(sl) {
      const v = VIEWS[sl === 'casco' || sl === 'gafas' ? 'head' : sl === 'zapatillas' || sl === 'calcetines' ? 'feet' : sl?.startsWith?.('calle_') ? 'street' : 'all'];
      camTo.splice(0, 4, ...v);
    },
    async show(look, kind, street = false) {
      const m = await get(kind);
      if (cur?.m !== m) { if (cur) turn.remove(cur.m); turn.add(m); }
      cur = { m, kind };
      const tt = kind === 'carretera' && ITEM[look.bici_carretera]?.colors?.tt === true;
      await setPose(m, kind, street ? 'menu' : tt ? 'tt' : null);
      m.position.set(street ? 0.12 : 0, 0, street ? 0.1 : 0); // de pie, el centro queda entre ciclista y bici (como en Inicio)
      await applyKit(m, street ? streetLook(look) : look, kind); // de calle: sin guantes y el cuerpo del color de la ropa
      // ropa de calle: se ve puesta mientras se mira el apartado Calle (como en Inicio con «De calle»)
      if (street) await streetOn(m, kind, loader).catch((e) => console.warn('Ropa de calle', e));
      dressStreet(m, look, street);
      box.classList.remove('wait');
      size();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    stop,
    release() { stop(); cur = null; ac.abort(); ro.disconnect(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); },
  };
}
