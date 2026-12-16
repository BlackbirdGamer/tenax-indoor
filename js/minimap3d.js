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
  }

  get active() { return !!this.viewer && !this.failed; }

  async init({ googleKey, ionToken } = {}) {
    if (this.viewer || this.failed || !window.Cesium) return !!this.viewer;
    const C = window.Cesium;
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
      v.scene.globe.tileCacheSize = 150;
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
          this.tileset = await C.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, { maximumScreenSpaceError: 24, cacheBytes: 96 * 1024 * 1024 });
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

  setRoute(route) {
    if (!this.viewer) return;
    const C = window.Cesium, v = this.viewer;
    v.entities.removeAll();
    const pts = [];
    for (let i = 0; i < route.n; i += 2) pts.push(route.lon[i], route.lat[i], route.ele[i] + 3);
    // la ruta por encima del suelo y visible a través de él (como en el modo realista)
    v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArrayHeights(pts), width: 4,
      material: C.Color.fromCssColorString('#ff7a1a'), depthFailMaterial: C.Color.fromCssColorString('#ff7a1a').withAlpha(0.45) } });
    this.dot = v.entities.add({
      position: C.Cartesian3.fromDegrees(route.lon[0], route.lat[0], route.ele[0] + 3),
      point: { pixelSize: 12, color: C.Color.fromCssColorString('#ff5a00'), outlineColor: C.Color.WHITE, outlineWidth: 3, disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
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
    const ele = pos.ele ?? 0;
    const p = C.Cartesian3.fromDegrees(pos.lon, pos.lat, ele + 3);
    this.dot.position = p;
    v.camera.lookAt(p, new C.HeadingPitchRange(this.heading, C.Math.toRadians(-38), 650));
    v.scene.requestRender();
  }

  destroy() {
    try { this.viewer?.destroy(); } catch (e) { /* nada */ }
    this.viewer = null;
  }
}
