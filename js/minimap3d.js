// Minimapa realista para el modo cartoon: la misma vista de pájaro del modo realista, en pequeño.
// Usa las mismas fuentes y en el mismo orden: 3D fotorrealista de Google (con la clave de Google o el
// token de Cesium ion del usuario) → relieve de Cesium ion + foto aérea → foto aérea sin relieve
// (Esri, sin clave). Así siempre hay minimapa realista, tenga o no claves el dispositivo.
// Para gastar poco: una vista pequeña, menos detalle que la vista grande, y se dibuja 4 veces por segundo.
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export class MiniEarth {
  constructor(container) {
    this.container = container;
    this.viewer = null;
    this.failed = false;
    this.mode = '';
    this.retries = 0;
    this.onFail = null; // lo pone app.js: volver al minimapa dibujado
  }

  get active() { return !!this.viewer && !this.failed; }

  async init({ googleKey, ionToken } = {}) {
    if (this.viewer || this.failed || !window.Cesium) return !!this.viewer;
    const C = window.Cesium;
    this.opts = { googleKey, ionToken };
    // En el teléfono, menos memoria: el iPhone quita el WebGL a la página si se pasa (pantalla en gris)
    const phone = (/iPhone|Android.*Mobile|Mobile/i.test(navigator.userAgent)) && Math.min(screen.width, screen.height) < 600;
    try {
      if (ionToken) C.Ion.defaultAccessToken = ionToken;
      const v = new C.Viewer(this.container, {
        animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false,
        sceneModePicker: false, navigationHelpButton: false, fullscreenButton: false, infoBox: false,
        selectionIndicator: false, baseLayer: false, requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        contextOptions: { webgl: { antialias: false } },
      });
      v.scene.screenSpaceCameraController.enableInputs = false;
      v.scene.globe.tileCacheSize = phone ? 60 : 150;
      if (phone) v.resolutionScale = 0.75;
      // Si el sistema le quita el lienzo WebGL, se rehace el minimapa (Cesium no se recupera solo)
      v.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._lost(); });
      v.scene.globe.depthTestAgainstTerrain = true;
      v.scene.skyAtmosphere.show = true;
      v.scene.fog.enabled = true;
      v.cesiumWidget.creditContainer.style.display = 'none';
      this.viewer = v;
      // 1) 3D fotorrealista de Google
      const sources = [];
      if (googleKey) sources.push(googleKey);
      if (ionToken) sources.push(undefined);
      for (const key of sources) {
        try {
          C.GoogleMaps.defaultApiKey = key;
          this.tileset = await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, { maximumScreenSpaceError: phone ? 32 : 24, cacheBytes: (phone ? 32 : 96) * 1024 * 1024, maximumCacheOverflowBytes: (phone ? 32 : 256) * 1024 * 1024 });
          v.scene.primitives.add(this.tileset);
          this.tileset.tileLoad?.addEventListener(() => v.scene.requestRender());
          v.scene.globe.show = false;
          this.mode = 'google';
          break;
        } catch (e) { console.warn('Minimapa: sin 3D de Google', e?.message || e); this.tileset = null; }
      }
      // 2) y 3) relieve + foto aérea, o solo la foto
      if (!this.tileset) {
        v.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({ url: ESRI, maximumLevel: 18, credit: 'Esri, Maxar, Earthstar Geographics' }));
        this.mode = 'flat';
        if (ionToken) {
          try { v.terrainProvider = await C.createWorldTerrainAsync(); this.mode = 'terrain'; } catch (e) { /* sin relieve */ }
        }
        v.scene.globe.tileLoadProgressEvent.addEventListener(() => v.scene.requestRender());
      }
      return true;
    } catch (e) {
      console.warn('Minimapa realista no disponible', e);
      this.failed = true;
      this.destroy();
      return false;
    }
  }

  _lost() {
    if (this._relost) return;
    this._relost = true;
    console.warn('Minimapa: el sistema ha quitado el lienzo WebGL; se rehace');
    setTimeout(() => this.destroy(), 0);
    if (this.retries++ >= 2) { this.failed = true; this._relost = false; this.onFail?.(); return; }
    setTimeout(async () => {
      this._relost = false;
      const ok = await this.init(this.opts || {});
      if (ok && this.route) this.setRoute(this.route); else if (!ok) this.onFail?.();
    }, 3000);
  }

  setRoute(route) {
    this.route = route;
    if (!this.viewer) return;
    const C = window.Cesium, v = this.viewer;
    v.entities.removeAll();
    const pts = [];
    for (let i = 0; i < route.n; i += 2) pts.push(route.lon[i], route.lat[i]);
    // Ruta y punto pegados al suelo que se ve (foto, relieve o 3D de Google). Antes iban a la altitud del GPX
    // sobre una foto plana a altura 0: vistos en inclinado, se desplazaban cientos de metros respecto al mapa.
    v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(pts), width: 4, clampToGround: true,
      classificationType: C.ClassificationType.BOTH, material: C.Color.fromCssColorString('#ff7a1a') } });
    this.dot = v.entities.add({
      position: C.Cartesian3.fromDegrees(route.lon[0], route.lat[0], 0),
      point: { pixelSize: 12, color: C.Color.fromCssColorString('#ff5a00'), outlineColor: C.Color.WHITE, outlineWidth: 3,
        heightReference: this.mode === 'flat' ? C.HeightReference.NONE : C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
    this.gh = null;
    this.heading = null;
  }

  // Vista de pájaro inclinada detrás del ciclista, mirando hacia donde va (como la cámara del modo realista)
  update(pos, ahead) {
    if (!this.viewer || !this.dot) return;
    const C = window.Cesium, v = this.viewer;
    const target = Math.atan2((ahead.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180), ahead.lat - pos.lat);
    if (this.heading == null) this.heading = target;
    let d = target - this.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    this.heading += d * 0.2;
    // altura del suelo que se ve en ese punto (para centrar la cámara justo en el ciclista)
    const carto = C.Cartographic.fromDegrees(pos.lon, pos.lat);
    let h = 0;
    if (this.mode === 'terrain') h = v.scene.globe.getHeight(carto) ?? this.gh ?? pos.ele ?? 0;
    else if (this.mode === 'google') { const s = v.scene.sampleHeightSupported ? v.scene.sampleHeight(carto, [this.dot]) : undefined; h = s ?? this.gh ?? (pos.ele ?? 0) + 50; }
    this.gh = this.gh == null ? h : this.gh + (h - this.gh) * 0.3;
    this.dot.position = C.Cartesian3.fromDegrees(pos.lon, pos.lat, this.mode === 'flat' ? 0 : this.gh);
    v.camera.lookAt(C.Cartesian3.fromDegrees(pos.lon, pos.lat, this.gh), new C.HeadingPitchRange(this.heading, C.Math.toRadians(-38), 650));
    v.scene.requestRender();
  }

  destroy() {
    try { this.viewer?.destroy(); } catch (e) { /* nada */ }
    this.viewer = null;
  }
}
