// Ciclista del menú principal (three.js): de pie junto a su bici, con una mano en el manillar, respirando, cargando el
// peso de una pierna a otra y mirando alrededor. Lleva lo equipado en la tienda (ropa, casco, gafas, zapatillas y bici)
// y la bici del tipo elegido en Ajustes. Se puede girar arrastrando. Solo se dibuja mientras se ve el inicio.
//
// La animación «menu» va en un GLB pequeño (models/ciclista_menu_<tipo>.glb, tools/build_menu_pose.py) que solo
// tiene el esqueleto: se aplica al modelo del ciclista por nombre de hueso, así no se descarga dos veces la malla.
let stage = null;
// Inicio «de calle» o «de ciclista» (botón bajo el muñeco). En ruta siempre va de ciclista.
const LOOK_KEY = 'rodillo3d.homeLook', GLASSES_KEY = 'rodillo3d.homeGlasses'; // gafas de calle: las elige el usuario
export const homeLook = () => (localStorage.getItem(LOOK_KEY) === 'calle' ? 'calle' : 'ciclista');
let pending = null;

export function showHome3D(box, kind, look) {
  if (!box) return;
  pending = { kind, look };
  (async () => {
    try {
      if (!stage) stage = await makeStage(box);
      if (pending) await stage.show(pending.kind, pending.look);
    } catch (e) {
      console.warn('Ciclista del inicio', e);
      box.classList.add('fail');
    }
  })();
}
export function stopHome3D() { stage?.stop(); }
// Al empezar a pedalear se libera su lienzo WebGL y sus modelos: en el iPhone la vista 3D de la ruta necesita esa memoria.
// Al volver a verse se crea de nuevo.
export function releaseHome3D() { try { stage?.release(); } catch (e) { /* nada */ } stage = null; }

async function makeStage(box) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { RIDER_PARAMS } = await import('./rider-params.js?v=183');
  const { applyKit } = await import('./kit.js?v=183');
  const ac = new AbortController(); // para quitar sus escuchas al liberarlo
  const { ITEM } = await import('./shop-data.js?v=183');
  const { streetOn, streetLook, dressStreet: dressStreetM } = await import('./street.js?v=183');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x9a9f80, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e2, 2.0); sun.position.set(3, 5, 3); scene.add(sun);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7); rim.position.set(-3, 2.5, -3); scene.add(rim);
  // sombra suave bajo ciclista y bici
  const sh = document.createElement('canvas'); sh.width = sh.height = 128;
  const g = sh.getContext('2d'); const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, 'rgba(30,34,12,0.42)'); grd.addColorStop(1, 'rgba(30,34,12,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(1.3, 2.4, 1); shadow.position.set(0.12, 0.002, 0.1);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const turn = new THREE.Group(); scene.add(turn);
  const pivot = new THREE.Group(); pivot.position.set(-0.12, 0, -0.1); turn.add(pivot); // centro entre ciclista y bici
  pivot.add(shadow);
  const loader = new GLTFLoader();
  const models = {};
  let cur = null, raf = 0, last = 0, ang = 0, drag = null, vel = 0, narrow = false;
  async function get(kind) {
    if (!models[kind]) {
      const p = RIDER_PARAMS[kind];
      models[kind] = Promise.all([
        loader.loadAsync(`models/${p.model}?v=${p.v}`),
        loader.loadAsync(`models/ciclista_menu_${kind}.glb?v=${p.menuV || 1}`),
      ]).then(([gl, menu]) => {
        const m = gl.scene;
        m.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
        const bones = new Set(); menu.scene.traverse((o) => bones.add(o.name));
        // bielas y pedales quietos (las pistas del esqueleto de la pose de pedaleo no se usan)
        const still = new THREE.AnimationMixer(m);
        for (const c of gl.animations) {
          const tr = c.tracks.filter((t) => !bones.has(t.name.split('.')[0]));
          if (tr.length) still.clipAction(new THREE.AnimationClip(c.name, c.duration, tr)).play();
        }
        still.setTime(0);
        const mixer = new THREE.AnimationMixer(m);
        const clip = menu.animations.find((a) => a.name === 'menu') || menu.animations[0];
        mixer.clipAction(clip).play();
        mixer.setTime(Math.random() * clip.duration);
        return { m, mixer };
      });
    }
    return models[kind];
  }
  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    // encuadre: ciclista entero (1,85 m) y la bici, también en pantallas estrechas
    // en un hueco estrecho (móvil, dentro de la tarjeta de los anillos) la bici se gira hacia la cámara para que
    // ciclista y bici quepan grandes
    narrow = cam.aspect < 0.8;
    const W = narrow ? 1.25 : 2.3, tanH = Math.tan((cam.fov * Math.PI) / 360);
    const dist = Math.max(4.2, W / (2 * tanH * cam.aspect));
    cam.position.set(0, 1.05, dist); cam.lookAt(0, 0.86, 0);
    cam.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(box);
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; drag = e.clientX; vel = 0; box.setPointerCapture(e.pointerId); box.classList.add('drag'); }, { signal: ac.signal });
  box.addEventListener('pointermove', (e) => { if (drag != null) { const d = (e.clientX - drag) * 0.01; ang += d; vel = d; drag = e.clientX; } }, { signal: ac.signal });
  const up = () => { drag = null; box.classList.remove('drag'); };
  box.addEventListener('pointerup', up, { signal: ac.signal }); box.addEventListener('pointercancel', up, { signal: ac.signal });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BASE = 1.35, BASE_NARROW = 0.75; // de tres cuartos: la bici de lado y el ciclista mirando a cámara
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!box.isConnected || box.offsetParent === null || document.hidden) { stop(); return; }
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t;
    if (drag == null) { ang += vel; vel *= 0.9; }
    turn.rotation.y = (narrow ? BASE_NARROW : BASE) + ang;
    if (cur && !reduce) cur.mixer.update(dt);
    renderer.render(scene, cam);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cur && !raf && box.offsetParent) raf = requestAnimationFrame(frame); }, { signal: ac.signal });
  // ---- Ropa de calle (solo en Inicio): sudadera o chaqueta y pantalón de chándal, sin casco; gafas opcionales
  // el montaje y los colores están en street.js (lo comparte la vista 3D de la tienda)
  const streetFor = (it, kind) => streetOn(it.m, kind, loader);
  const dressStreet = (it, look, on) => dressStreetM(it.m, look, on);
  const lookBtn = box.querySelector('.h3d-look');
  const glassBtn = box.querySelector('.h3d-glasses');
  const paintBtn = () => {
    if (lookBtn) lookBtn.innerHTML = homeLook() === 'calle' ? '<i class="h3d-ico">🚴</i> De ciclista' : '<i class="h3d-ico">👕</i> De calle';
    if (glassBtn) { glassBtn.hidden = homeLook() !== 'calle'; const g = localStorage.getItem(GLASSES_KEY) === '1'; glassBtn.textContent = '🕶️ Gafas'; glassBtn.title = g ? 'Quitar las gafas' : 'Ponerle las gafas'; glassBtn.setAttribute('aria-pressed', g); }
  };
  glassBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    localStorage.setItem(GLASSES_KEY, localStorage.getItem(GLASSES_KEY) === '1' ? '0' : '1');
    paintBtn();
    if (cur && lastShow) dressStreet(cur, lastShow.look, homeLook() === 'calle');
  }, { signal: ac.signal });
  paintBtn();
  lookBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    localStorage.setItem(LOOK_KEY, homeLook() === 'calle' ? 'ciclista' : 'calle');
    paintBtn();
    if (cur && lastShow) api.show(lastShow.kind, lastShow.look);
  }, { signal: ac.signal });
  let lastShow = null;
  const api = {
    async show(kind, look) {
      lastShow = { kind, look };
      const it = await get(kind);
      if (cur?.m !== it.m) { if (cur) pivot.remove(cur.m); pivot.add(it.m); }
      cur = it;
      const street = homeLook() === 'calle';
      await applyKit(it.m, street ? streetLook(look) : look, kind);
      if (street) await streetFor(it, kind).catch((e) => console.warn('Ropa de calle', e));
      dressStreet(it, look, street);
      box.classList.remove('wait');
      size();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    stop,
    release() { stop(); cur = null; ac.abort(); ro.disconnect(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); },
  };
  return api;
}
