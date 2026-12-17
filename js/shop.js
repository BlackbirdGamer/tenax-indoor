// Tienda: puntos TENAX, compras y lo equipado (todo en este dispositivo), y su pantalla con vista previa 3D.
import { history } from './store.js?v=123';
import { BRANDS } from './shop-brands.js?v=123';
import { ITEMS, ITEM, SLOTS, RARITY, DEFAULT_COLORS } from './shop-data.js?v=123';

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
// Más adelante sumarán los logros.
export function pointsEarned() {
  let p = WELCOME_POINTS;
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

// ---------- pantalla ----------
const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('es-ES');
let slot = 'maillot';
let brandF = '';
let tryOn = null; // producto que se está probando (sin comprar)
let confirmId = null;
let preview = null;

export function initShop() {
  $('shop-tabs').innerHTML = SLOTS.map((s) => `<button data-slot="${s.id}" aria-pressed="${s.id === slot}">${s.name}</button>`).join('');
  $('shop-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    slot = b.dataset.slot; tryOn = null; confirmId = null;
    renderShop();
  });
  $('shop-brand').innerHTML = '<option value="">Todas las marcas</option><option value="__mine">Lo que ya tengo</option>' + BRANDS.map((b) => `<option value="${b.id}">${b.name}</option>`).join('');
  $('shop-brand').addEventListener('change', (e) => { brandF = e.target.value; renderShop(); });
  $('shop-grid').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-item]')) e.target.click(); });
  $('shop-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-item]');
    if (!card) return;
    const it = ITEM[card.dataset.item];
    const act = e.target.closest('[data-act]')?.dataset.act;
    const s = shopState();
    if (act === 'buy') {
      if (confirmId !== it.id) { confirmId = it.id; tryOn = it.id; return renderShop(); }
      if (points() < it.price) return renderShop();
      s.owned.push(it.id); s.spent += it.price; s.equip[it.slot] = it.id; saveState(s);
      confirmId = null; tryOn = null;
      $('shop-msg').textContent = `¡Comprado! ${it.name} ya está equipado.`;
    } else if (act === 'equip') {
      s.equip[it.slot] = it.id; saveState(s); tryOn = null; confirmId = null;
      $('shop-msg').textContent = `${it.name} equipado.`;
    } else if (act === 'cancel') {
      confirmId = null;
    } else {
      tryOn = tryOn === it.id ? null : it.id; confirmId = null;
      $('shop-msg').textContent = '';
    }
    renderShop();
  });
}

function swatches(it) {
  const c = it.colors || DEFAULT_COLORS[it.slot] || {};
  const vals = Object.entries(c).filter(([k, v]) => k !== 'logo' && typeof v === 'string' && v[0] === '#').map(([, v]) => v);
  if (c.p?.c) vals.splice(1, 0, c.p.c); // color del dibujo del maillot
  return [...new Set(vals)].slice(0, 4).map((h) => `<i style="background:${h}"></i>`).join('');
}

export function renderShop() {
  const s = shopState();
  const pts = points();
  $('shop-points').textContent = fmt(pts);
  for (const b of $('shop-tabs').children) b.setAttribute('aria-pressed', b.dataset.slot === slot);
  const eq = equipped();
  const list = ITEMS.filter((i) => i.slot === slot && (!brandF || (brandF === '__mine' ? owns(s, i) : i.brand === brandF))).sort((a, b) => a.price - b.price);
  $('shop-empty').hidden = list.length > 0;
  $('shop-empty').textContent = brandF === '__mine' ? 'Aún no tienes nada de este tipo. Lo gratis de TENAX ya es tuyo.' : 'Esta marca no tiene productos de este tipo. Prueba con otra o con todas.';
  $('shop-grid').innerHTML = list.map((it) => {
    const br = BRAND[it.brand];
    const have = owns(s, it);
    const on = eq[it.slot] === it.id;
    let btn;
    if (on) btn = '<span class="sh-on">Equipado</span>';
    else if (have) btn = '<button data-act="equip" class="go">Equipar</button>';
    else if (confirmId === it.id) {
      btn = pts >= it.price
        ? `<button data-act="buy" class="buy ok">Confirmar ${fmt(it.price)} pts</button><button data-act="cancel" class="ghost">No</button>`
        : `<span class="sh-need">Te faltan ${fmt(it.price - pts)} pts</span><button data-act="cancel" class="ghost">Vale</button>`;
    } else btn = `<button data-act="buy" class="buy">${fmt(it.price)} pts</button>`;
    return `<div class="sh-card${tryOn === it.id ? ' try' : ''}${on ? ' on' : ''}" data-item="${it.id}" role="button" tabindex="0">
      <span class="sh-logo">${br.svg}</span>
      <span class="sh-tx"><small>${br.name}</small><b>${it.name}</b><span class="sh-sw">${swatches(it)}</span></span>
      <em class="rar r-${it.rarity}">${RARITY[it.rarity].name}</em>
      <span class="sh-act">${btn}</span></div>`;
  }).join('');
  const look = { ...eq };
  if (tryOn) look[ITEM[tryOn].slot] = tryOn;
  const kind = slot === 'bici_montana' ? 'montana' : slot === 'bici_carretera' ? 'carretera' : (preview?.kind || 'carretera');
  $('shop-try').textContent = tryOn ? `Probando: ${ITEM[tryOn].name}` : 'Tu ciclista';
  showPreview(look, kind);
}

// ---------- vista previa 3D (three.js, solo mientras la tienda está abierta) ----------
async function showPreview(look, kind) {
  const box = $('shop-3d');
  try {
    if (!preview) preview = await makePreview(box);
    await preview.show(look, kind);
  } catch (e) {
    console.warn('Vista previa de la tienda', e);
    box.classList.add('fail');
  }
}
export function stopShopPreview() { preview?.stop(); }

async function makePreview(box) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { RIDER_PARAMS } = await import('./rider-params.js?v=123');
  const { applyKit } = await import('./kit.js?v=123');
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
  cam.position.set(0, 1.25, 4.6); cam.lookAt(0, 0.72, 0);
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
          for (const c of gl.animations) mix.clipAction(c).play();
          mix.setTime(0.25);
        }
        return m;
      });
    }
    return models[kind];
  }
  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(box);
  box.addEventListener('pointerdown', (e) => { drag = e.clientX; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', (e) => { if (drag != null) { ang += (e.clientX - drag) * 0.01; drag = e.clientX; } });
  box.addEventListener('pointerup', () => { drag = null; });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!box.isConnected || box.offsetParent === null) { stop(); return; }
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t;
    if (drag == null && !reduce) ang += dt * 0.35;
    turn.rotation.y = ang;
    renderer.render(scene, cam);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  return {
    get kind() { return cur?.kind; },
    async show(look, kind) {
      const m = await get(kind);
      if (cur?.m !== m) { if (cur) turn.remove(cur.m); turn.add(m); }
      cur = { m, kind };
      await applyKit(m, look, kind);
      box.classList.remove('wait');
      size();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    stop,
  };
}
