// Vista 3D con CesiumJS: Google Photorealistic 3D Tiles (si hay clave) o relieve + satélite.
/* global Cesium */
import { Rider } from './rider.js?v=214';
import { sampleAt } from './gpx.js?v=214';
import { RealWeather } from './weather-real.js?v=214';

const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;

export class Scene3D {
  constructor(containerId) {
    this.containerId = containerId;
    this.viewer = null;
    this.tileset = null;
    this.heading = null;
    this.heightOffset = null; // diferencia entre la altura de la malla 3D y la del GPX
    this.camRange = 60;
    this.camPitch = -14;
    this.mode = 'none';
    this.mobile = Scene3D.isMobile();
    this.camMode = 'rider';
    this.riderObj = null;
    this.failed = 0;
  }

  // rider = detrás del ciclista a su altura, chase = detrás y en alto, drone = vista de pájaro,
  // free = cámara libre con el ratón o el dedo
  setCameraMode(m) {
    this.camMode = m;
    if (this.viewer) this.viewer.scene.screenSpaceCameraController.enableInputs = m === 'free' && !TOUCH;
    if (m === 'rider') { this.camRange = 5.6; this.camPitch = -9; }
    if (this.rider) this.rider.point.show = m === 'drone' || m === 'chase' || m === 'free';
    if (m === 'chase') { this.camRange = 60; this.camPitch = -14; }
    if (m === 'drone') { this.camRange = 450; this.camPitch = -38; }
    if (m === 'free' && this.viewer) {
      // Suelta la cámara en su posición actual para moverla libremente
      const cam = this.viewer.camera;
      const pos = cam.positionWC.clone(), dir = cam.directionWC.clone(), up = cam.upWC.clone();
      cam.lookAtTransform(Cesium.Matrix4.IDENTITY);
      cam.setView({ destination: pos, orientation: { direction: dir, up } });
    }
  }

  status() {
    if (this.mode === 'google') return { label: 'Terreno 3D Google' + (this.via === 'Cesium ion' ? ' (ion)' : ''), loaded: !!this.tileset?.tilesLoaded, failed: this.failed };
    return { label: this.mode === 'terrain' ? 'Relieve + satélite' : 'Satélite', loaded: !!this.viewer?.scene.globe.tilesLoaded, failed: this.failed };
  }

  async init({ googleKey, ionToken }) {
    if (ionToken) Cesium.Ion.defaultAccessToken = ionToken;
    const v = new Cesium.Viewer(this.containerId, {
      animation: false, timeline: false, baseLayerPicker: false, geocoder: false,
      homeButton: false, sceneModePicker: false, navigationHelpButton: false,
      fullscreenButton: false, infoBox: false, selectionIndicator: false,
      baseLayer: false, requestRenderMode: false,
    });
    this.viewer = v;
    // El dibujado lo controla la app (render()), para poder hacer pasadas de exploración por delante
    v.useDefaultRenderLoop = false;
    // El control de cámara de Cesium «corregía» la cámara tras cada pasada de exploración (la inclinaba
    // de -9° a -29° un fotograma de cada tres): eran los botes que se veían. La app ya evita que la
    // cámara se meta bajo el suelo por su cuenta.
    v.scene.screenSpaceCameraController.enableCollisionDetection = false;
    // La cámara solo la mueve la app: tocar o arrastrar sobre la escena no la mueve (salvo cámara libre con ratón)
    v.scene.screenSpaceCameraController.enableInputs = this.camMode === 'free' && !TOUCH;
    v.cesiumWidget.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    v.scene.globe.depthTestAgainstTerrain = true;
    v.scene.globe.tileCacheSize = this.mobile ? 400 : 1000; // relieve: guardar más teselas (vista + exploración)
    v.scene.skyAtmosphere.show = true;
    v.scene.fog.enabled = true;
    v.scene.postProcessStages.fxaa.enabled = true;

    let ok = false;
    // Orden: clave de Google directa (fuera de Europa) → Google 3D a través de Cesium ion
    // (funciona desde España con una cuenta gratuita de ion) → relieve + satélite.
    const sources = [];
    if (googleKey) sources.push({ via: 'Google', key: googleKey });
    if (ionToken) sources.push({ via: 'Cesium ion', key: undefined });
    this.googleError = '';
    for (const src of sources) {
      try {
        Cesium.GoogleMaps.defaultApiKey = src.key;
        this.tileset = await Cesium.createGooglePhotorealistic3DTileset(
          { onlyUsingWithGoogleGeocoder: true },
          {
            maximumScreenSpaceError: 8, showCreditsOnScreen: true, cacheBytes: Scene3D.cacheBytes(),
            // Que siga pidiendo teselas aunque la cámara se mueva (y con las pasadas de exploración)
            cullRequestsWhileMoving: false,
            // Máximo detalle en el centro de la vista (la calle por la que se rueda); algo menos en los
            // bordes de la pantalla y cerca del horizonte, donde no se nota y se ahorran descargas.
            foveatedScreenSpaceError: true, foveatedConeSize: 0.35, foveatedTimeDelay: 0,
            foveatedMinimumScreenSpaceErrorRelaxation: 6,
            dynamicScreenSpaceError: true, dynamicScreenSpaceErrorDensity: 2.0e-4, dynamicScreenSpaceErrorFactor: 24,
          }
        );
        this.via = src.via;
        break;
      } catch (e) {
        const msg = e?.message || String(e);
        this.googleError += `${src.via}: ${/403/.test(msg) ? 'acceso denegado (403)' : /401/.test(msg) ? 'token no válido (401)' : /404/.test(msg) ? 'falta añadir el recurso en ion (404)' : msg}. `;
        console.warn('No se pudieron cargar las teselas 3D de Google vía ' + src.via, e);
      }
    }
    if (this.tileset) {
      try {
        v.scene.primitives.add(this.tileset);
        this.tileset.tileFailed.addEventListener((e) => { this.failed++; console.warn('Tesela 3D fallida', e?.url, e?.message); });
        v.scene.globe.show = false;
        // Niebla suave: lo más lejano se funde con el cielo en vez de verse a medio cargar
        v.scene.fog.enabled = true;
        v.scene.fog.density = 3.0e-4;
        v.scene.fog.minimumBrightness = 0.6;
        this.mode = 'google';
        ok = true;
      } catch (e) {
        console.warn('No se pudieron cargar las teselas 3D de Google', e);
      }
    }
    if (!ok) {
      // Relieve + satélite (Esri World Imagery, sin clave)
      const imagery = v.imageryLayers.addImageryProvider(
        new Cesium.UrlTemplateImageryProvider({
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          maximumLevel: 19,
          credit: 'Imágenes: Esri, Maxar, Earthstar Geographics',
        })
      );
      imagery.imageryProvider?.errorEvent?.addEventListener(() => this.failed++);
      try {
        v.terrainProvider = await Cesium.createWorldTerrainAsync();
        v.terrainProvider.errorEvent?.addEventListener(() => this.failed++);
        this.mode = 'terrain';
      } catch (e) {
        console.warn('Sin relieve 3D (falta token de Cesium ion)', e);
        this.mode = 'flat';
      }
    }
    return this.mode;
  }

  setRoute(route, bikeKind = 'carretera') {
    const v = this.viewer;
    // Luz de día: hora solar de las 11:00 en la zona de la ruta
    const lon0 = route.lon[0];
    v.clock.shouldAnimate = false;
    v.clock.currentTime = Cesium.JulianDate.fromDate(new Date(Date.UTC(2025, 5, 21, 11) - (lon0 / 15) * 3600e3));
    if (this.wx) { this.wx._ms = 0; this.wx.origin = null; }
    if (!this.riderObj) this.riderObj = new Rider(v);
    this.bikeKind = bikeKind;
    this.riderReady = this.riderObj.load(bikeKind).catch((e) => console.warn('No se pudo cargar el ciclista 3D', e));
    if (this.routeEntity) v.entities.remove(this.routeEntity);
    const positions = [];
    const every = Math.max(1, Math.round(20 / route.step));
    for (let i = 0; i < route.n; i += every) positions.push(Cesium.Cartesian3.fromDegrees(route.lon[i], route.lat[i]));
    this.routeEntity = v.entities.add({
      polyline: {
        positions,
        clampToGround: true,
        width: 7,
        material: new Cesium.PolylineOutlineMaterialProperty({
          color: Cesium.Color.fromCssColorString('#ff7a1a').withAlpha(0.85),
          outlineColor: Cesium.Color.WHITE.withAlpha(0.6),
          outlineWidth: 1.5,
        }),
      },
    });
    if (!this.rider) {
      this.riderPos = new Cesium.Cartesian3();
      this.rider = v.entities.add({
        position: new Cesium.CallbackProperty(() => this.riderPos, false),
        point: {
          pixelSize: 16, color: Cesium.Color.fromCssColorString('#ff5a00'),
          outlineColor: Cesium.Color.WHITE, outlineWidth: 3,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    }
    this.rider.point.show = this.camMode !== 'rider';
    this.heading = null;
    this.bikeHeading = null;
    this.camHeading = null;
    this.camLift = 0;
    this.effRange = null;
    this.effPitch = null;
    this.sinceValid = 0;
    this.heightOffset = null;
    this.groundPos = new Cesium.Cartesian3();
  }

  // Altura del suelo bajo el punto (malla 3D o relieve)
  _groundHeight(lat, lon) {
    const s = this.viewer.scene;
    const c = Cesium.Cartographic.fromDegrees(lon, lat);
    if (this.mode === 'google' && s.sampleHeightSupported) {
      const h = s.sampleHeight(c, [this.rider, this.routeEntity, this.riderObj?.model].filter(Boolean));
      if (h !== undefined) return h;
    } else if (this.mode === 'terrain') {
      const h = s.globe.getHeight(c);
      if (h !== undefined) return h;
    }
    return undefined;
  }

  // pos = punto actual; ahead = punto unos metros más adelante (para el rumbo)
  // anim = { dt, speed (m/s), cadence (rpm) } para animar el ciclista
  update(pos, ahead, anim, near) {
    if (!this.viewer) return;
    const dt = anim?.dt ?? 1 / 30;
    const k = (tau) => 1 - Math.exp(-Math.max(dt, 1 / 120) / tau);
    let h = this._groundHeight(pos.lat, pos.lon);
    // La malla de Google da alturas sobre el elipsoide: difieren de la altitud del GPX en el geoide
    // (entre -110 y +90 m en todo el mundo). Lo que quede fuera es una lectura errónea (teselas
    // aún sin cargar) y se descarta.
    if (h != null && this.mode === 'google' && (h - pos.ele < -120 || h - pos.ele > 110)) h = undefined;
    if (this.mode === 'google') this.sinceValid = h != null ? 0 : (this.sinceValid || 0) + dt;
    let ground;
    if (h != null) {
      const off = h - pos.ele;
      const prev = this.heightOffset;
      // Con la malla de Google, un salto hacia arriba suele ser un árbol, coche o tejado: se ignora
      // un rato; si se mantiene, se acepta (era el suelo de verdad).
      let outlier = this.mode === 'google' && prev !== null && off - prev > 4;
      if (outlier) { this.spikes = (this.spikes || 0) + 1; if (this.spikes > 45) outlier = false; } else this.spikes = 0;
      // (desde la vista de pájaro se suaviza mucho más: los tejados y árboles bajo el punto hacían botar la imagen)
      if (!outlier) this.heightOffset = prev === null ? off : prev + (off - prev) * k(this.camMode === 'drone' ? 1.5 : this.mode === 'google' ? 0.3 : 0.15);
      ground = this.mode === 'google' ? pos.ele + this.heightOffset : h;
    } else {
      ground = pos.ele + (this.heightOffset ?? (this.mode === 'flat' ? -pos.ele : 50));
    }
    Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, ground + 1.2, undefined, this.riderPos);
    Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, ground + 0.02, undefined, this.groundPos);

    const target = Math.atan2(
      (ahead.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180),
      ahead.lat - pos.lat
    );
    const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    if (this.heading === null) this.heading = target;
    this.heading += wrap(target - this.heading) * k(0.7);
    // El ciclista mira hacia el tramo inmediato (unos metros por delante) para seguir bien las curvas
    const n = near && (near.lat !== pos.lat || near.lon !== pos.lon) ? near : ahead;
    const bikeTarget = Math.atan2((n.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180), n.lat - pos.lat);
    if (this.bikeHeading == null) this.bikeHeading = bikeTarget;
    this.bikeHeading += wrap(bikeTarget - this.bikeHeading) * k(0.25);
    const ro = this.riderObj;
    // Si el ciclista no llegó a cargarse (red lenta), se reintenta cada 5 s
    if (ro && !ro.model && !ro.busy && this.bikeKind && performance.now() - (this._riderRetry || 0) > 5000) {
      this._riderRetry = performance.now();
      ro.kind = null;
      this.riderReady = ro.load(this.bikeKind).catch((e) => console.warn('No se pudo cargar el ciclista 3D', e));
    }
    if (ro?.model) {
      ro.place(this.groundPos, this.bikeHeading, pos.grade || 0);
      if (anim) ro.animate(anim.dt, anim.speed, anim.cadence);
    }
    if (this.camMode === 'free') return; // el usuario mueve la cámara

    const cam = this.viewer.camera;
    // Vista de personaje: la cámara sigue la dirección de la bici (suavizada); en las demás, la del tramo de 40 m
    if (this.camHeading == null) this.camHeading = this.bikeHeading;
    this.camHeading += wrap(this.bikeHeading - this.camHeading) * k(0.5);
    const camH = (this.camMode === 'rider' ? this.camHeading : this.heading) + (this.orbit || 0); // orbit: modo rotar del visor
    // Con el 3D de Google, las teselas de detalle solo se cargan bien vistas desde algo de altura:
    // mientras no haya suelo fiable bajo el ciclista (al empezar o tras un salto), la cámara sube y
    // luego baja suavemente a su sitio.
    const needHigh = this.mode === 'google' && this.camMode !== 'drone' &&
      (this.heightOffset === null || this.sinceValid > 1.5);
    const tR = needHigh ? Math.max(this.camRange, 300) : this.camRange;
    const tP = needHigh ? Math.min(this.camPitch, -35) : this.camPitch;
    this.effRange = this.effRange == null ? tR : Math.exp(Math.log(this.effRange) + (Math.log(tR) - Math.log(this.effRange)) * k(0.7));
    this.effPitch = this.effPitch == null ? tP : this.effPitch + (tP - this.effPitch) * k(0.7);
    const look = (extra) => {
      this._lastHpr = new Cesium.HeadingPitchRange(camH, Cesium.Math.toRadians(this.effPitch - extra), this.effRange);
      cam.lookAt(this.riderPos, this._lastHpr);
    };
    // Que la cámara no se meta bajo el terreno (cuestas, taludes). Se mide el suelo bajo la posición de
    // la cámara SIN elevar y se calcula cuánto hay que subirla: así no se realimenta (antes subía,
    // dejaba de detectar suelo, bajaba y volvía a subir varias veces por segundo: los «botes»).
    let lift = this.camLift || 0;
    if (this.camMode === 'rider') {
      look(0);
      const cc = cam.positionCartographic;
      const gh = this.mode === 'google'
        ? this.viewer.scene.sampleHeight(cc, [this.rider, this.routeEntity, ro?.model].filter(Boolean))
        : this.viewer.scene.globe.getHeight(cc);
      const riderH = Cesium.Cartographic.fromCartesian(this.riderPos).height;
      let need = 0;
      // Lecturas muy por encima (un árbol, una farola, un muro) no cuentan
      if (gh != null && gh - riderH < 6) {
        const minCam = gh + 1.1; // altura mínima de la cámara sobre el suelo
        const r = this.effRange;
        const want = Math.asin(Math.max(-1, Math.min(1, (minCam - riderH) / r))) * 180 / Math.PI; // ángulo hacia abajo necesario
        need = Math.max(0, Math.min(25, want + this.effPitch));
      }
      // Sube rápido y baja despacio
      lift += (need - lift) * k(need > lift ? 0.15 : 1.2);
      this.camLift = lift;
    }
    look(lift);
  }

  zoom(delta) {
    const min = this.camMode === 'rider' ? 2.5 : 20;
    this.camRange = Math.max(min, Math.min(this.camMode === 'rider' ? 40 : 600, this.camRange * (delta > 0 ? 1.15 : 0.87)));
  }
  tilt(delta) { this.camPitch = Math.max(-80, Math.min(this.camMode === 'rider' ? 5 : -5, this.camPitch + delta)); }

  // ---------- Dibujado y carga por delante ----------
  // Cada pocos fotogramas se hace una pasada invisible con la cámara de personaje colocada más adelante
  // en la ruta (no se llega a ver: se dibuja encima el fotograma normal). Así se piden y preparan las
  // teselas antes de que el ciclista llegue. scoutD = hasta dónde está ya preparado el recorrido.
  resetScout(fromDist) { this.scoutD = fromDist; this.scoutFrames = 0; this.scoutT = 0; this.frameNo = 0; }

  // Cesium cancela las descargas de las teselas que no se han dibujado en el último fotograma. Con las
  // pasadas de exploración (otra vista) eso cancelaba en cada pasada lo que pedía la vista normal, y al
  // revés: ni la calle actual ni la de delante terminaban de cargar. Se vacía la lista antes de dibujar
  // para que todas las descargas lleguen a su fin (quedan en la memoria y se usan al llegar).
  // Clima (weather.js): luz de la hora, nubes, niebla, lluvia y nieve
  applyWeather(w, dt) {
    if (!this.viewer) return;
    if (!this.wx) this.wx = new RealWeather(this);
    this.wx.update(w, dt);
  }

  _keepRequests() { if (this.tileset?._requestedTilesInFlight) this.tileset._requestedTilesInFlight.length = 0; }

  render(route, distance, scout = true) {
    const v = this.viewer;
    if (!v) return;
    this._keepRequests();
    this.frameNo = (this.frameNo || 0) + 1;
    // Vista de pájaro: la pasada de exploración (un segundo dibujado completo) se comía uno de cada tres
    // fotogramas en el iPad y la imagen avanzaba a tirones: «vibraciones». Desde tan alto la propia vista
    // ya carga cientos de metros por delante, así que solo se explora con el ciclista parado (precarga, pausa).
    const moving = this._lastDist != null && Math.abs(distance - this._lastDist) > 0.005;
    this._lastDist = distance;
    if (scout && route && this.camMode !== 'free' && this.mode !== 'flat' && this.frameNo % 3 === 0 &&
        this.heightOffset !== null && this._lastHpr && !(this.camMode === 'drone' && moving)) {
      this._scout(route, distance);
    }
    v.render();
  }

  // Cuánto se prepara por delante. Con el 3D de Google cada km a ras de suelo ocupa unos 600 MB: si se
  // pide más de lo que cabe en la memoria, Cesium tira lo ya cargado (incluido lo que el ciclista tiene
  // justo delante) y se ven texturas rotas. Por eso se limita a lo que cabe.
  scoutAhead() { return this.mode === 'google' ? (this.mobile ? 700 : 2000) : (this.mobile ? 1500 : 2500); }
  preloadKm() { return this.scoutAhead() / 1000; }

  _scout(route, distance) {
    if (this.scoutD == null || this.scoutD < distance + 150) { this.scoutD = distance + 150; this.scoutFrames = 0; this.scoutT = 0; }
    if (this.scoutD >= Math.min(route.total, distance + this.scoutAhead())) return; // ya va bastante por delante
    const d = this.scoutD;
    const pos = sampleAt(route, d);
    const n = sampleAt(route, Math.min(route.total, d + 8));
    const hd = n.lat === pos.lat && n.lon === pos.lon ? (this.bikeHeading ?? 0)
      : Math.atan2((n.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180), n.lat - pos.lat);
    const ground = pos.ele + this.heightOffset;
    const target = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, ground + 1.2);
    const cam = this.viewer.camera;
    const s = this.viewer.scene;
    cam.lookAt(target, this.camMode === 'drone' ? new Cesium.HeadingPitchRange(this._lastHpr.heading, this._lastHpr.pitch, this._lastHpr.range)
      : new Cesium.HeadingPitchRange(hd, Cesium.Math.toRadians(-9), 5.6));
    s.render(this.viewer.clock.currentTime);
    this._keepRequests();
    let pending;
    if (this.mode === 'google') {
      const st = this.tileset.statistics;
      pending = st.numberOfPendingRequests + st.numberOfTilesProcessing;
    } else {
      pending = s.globe.tilesLoaded ? 0 : 1;
    }
    cam.lookAt(this.riderPos, this._lastHpr); // vuelve la cámara normal
    this.scoutFrames++;
    if (!this.scoutT) this.scoutT = performance.now();
    // Parada lista: sin peticiones pendientes (tras unas pasadas) o se agota el tiempo
    // (las descargas pendientes incluyen las de la vista normal: basta con que queden muy pocas)
    if ((pending <= 2 && this.scoutFrames >= 4) || performance.now() - this.scoutT > 6000) {
      this.scoutD += 120;
      this.scoutFrames = 0;
      this.scoutT = 0;
    }
  }

  // Memoria para guardar teselas ya cargadas (más en ordenador que en tablet o móvil)
  static isMobile() {
    return /iPad|iPhone|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  }

  static cacheBytes() {
    const mobile = Scene3D.isMobile();
    return (mobile ? 640 : 2048) * 1024 * 1024;
  }

  _loaded() {
    if (this.mode === 'google') return !!this.tileset?.tilesLoaded;
    return !!this.viewer?.scene.globe.tilesLoaded;
  }

  // Precarga: recorre (oculto tras la pantalla de carga) el principio de la ruta con la cámara a ras
  // de suelo, esperando en cada parada a que el terreno esté cargado. onProgress(0..1, texto).
  // Devuelve una función para cancelar (botón «Saltar»).
  preload(route, startDist, km, onProgress) {
    let cancelled = false;
    const done = new Promise((resolve) => {
      const stopEvery = 150;
      const endDist = Math.min(route.total, startDist + km * 1000);
      const stops = [];
      for (let d = startDist; d <= endDist; d += stopEvery) stops.push(d);
      const firstW = 0.35; // la primera parada (con la vista general) pesa más
      let i = 0, t0 = performance.now(), last = t0, stable = 0;
      const step = (now) => {
        if (cancelled) { this.heading = this.bikeHeading = this.camHeading = null; this.resetScout(startDist); return resolve(false); }
        const dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        const d = stops[i];
        const pos = sampleAt(route, d);
        const ahead = sampleAt(route, Math.min(route.total, d + 40));
        const near = sampleAt(route, Math.min(route.total, d + 6));
        this.update(pos, ahead.lat === pos.lat && ahead.lon === pos.lon ? sampleAt(route, d - 40) : ahead, { dt, speed: 0, cadence: 0 }, near);
        this.viewer.render();
        // Lista la parada cuando la cámara está ya abajo, hay suelo fiable y no quedan teselas pendientes
        const down = this.effRange != null && Math.abs(this.effRange - this.camRange) < 1;
        const ground = this.mode !== 'google' || (this.heightOffset !== null && this.sinceValid === 0);
        const riderOk = i < stops.length - 1 || !!this.riderObj?.model;
        stable = down && ground && riderOk && this._loaded() ? stable + 1 : 0;
        const waited = (now - t0) / 1000;
        const limit = i === 0 ? 60 : 10;
        const frac = Math.min(0.95, waited / limit) * (stable > 0 ? 1 : 0.9);
        const base = i === 0 ? 0 : firstW + ((1 - firstW) * (i - 1)) / Math.max(1, stops.length - 1);
        const span = i === 0 ? firstW : (1 - firstW) / Math.max(1, stops.length - 1);
        onProgress(base + span * frac, i === 0 ? 'Cargando la zona de salida…' : `Cargando el recorrido: km ${(d / 1000).toFixed(1)} de ${(endDist / 1000).toFixed(1)}`);
        if (stable >= 8 || waited > limit) {
          i++; t0 = now; stable = 0;
          if (i >= stops.length) { onProgress(1, 'Listo'); this.heading = this.bikeHeading = this.camHeading = null; this.resetScout(endDist); return resolve(true); }
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return { done, cancel: () => { cancelled = true; } };
  }

  flyOverview(route) {
    const rect = Cesium.Rectangle.fromDegrees(
      Math.min(...route.lon), Math.min(...route.lat), Math.max(...route.lon), Math.max(...route.lat)
    );
    this.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    this.viewer.camera.flyTo({ destination: rect, duration: 1.5 });
  }
}
