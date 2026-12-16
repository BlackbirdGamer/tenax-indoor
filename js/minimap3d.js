// Minimapa con foto aérea real (Cesium ion) para el modo cartoon: vista de pájaro que sigue al ciclista,
// con la ruta encima. Solo se activa si el usuario tiene su propio token de Cesium ion en Ajustes (nunca
// se usa el token de demostración). Para gastar poco del plan gratuito de ion: sin relieve 3D (solo la
// foto), un nivel de detalle tope, una vista pequeña y se dibuja solo cuando cambia algo (4 veces/s).
export class MiniEarth {
  constructor(container) {
    this.container = container;
    this.viewer = null;
    this.failed = false;
  }

  get active() { return !!this.viewer && !this.failed; }

  async init(ionToken) {
    if (this.viewer || this.failed || !ionToken || !window.Cesium) return false;
    try {
      const C = window.Cesium;
      C.Ion.defaultAccessToken = ionToken;
      const imagery = await C.IonImageryProvider.fromAssetId(2, { maximumLevel: 17 }); // foto aérea
      const v = new C.Viewer(this.container, {
        animation: false, timeline: false, baseLayerPicker: false, geocoder: false, homeButton: false,
        sceneModePicker: false, navigationHelpButton: false, fullscreenButton: false, infoBox: false,
        selectionIndicator: false, baseLayer: new C.ImageryLayer(imagery), requestRenderMode: true,
        maximumRenderTimeChange: Infinity, skyBox: false, skyAtmosphere: false,
        contextOptions: { webgl: { alpha: false, antialias: false } },
      });
      v.scene.globe.tileCacheSize = 120;
      v.scene.globe.maximumScreenSpaceError = 2.5;
      v.scene.fog.enabled = false;
      v.scene.screenSpaceCameraController.enableInputs = false;
      v.cesiumWidget.creditContainer.style.display = 'none';
      this.viewer = v;
      return true;
    } catch (e) {
      console.warn('Minimapa aéreo no disponible', e);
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
    for (let i = 0; i < route.n; i += 3) pts.push(route.lon[i], route.lat[i]);
    v.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(pts), width: 4, material: C.Color.fromCssColorString('#ff7a1a'), clampToGround: false } });
    this.dot = v.entities.add({
      position: C.Cartesian3.fromDegrees(route.lon[0], route.lat[0]),
      point: { pixelSize: 11, color: C.Color.fromCssColorString('#ff5a00'), outlineColor: C.Color.WHITE, outlineWidth: 3 },
    });
    this.heading = null;
  }

  // Sigue al ciclista: centrado, de cara al sentido de la marcha, a unos 1.200 m de altura
  update(pos, ahead) {
    if (!this.viewer || !this.dot) return;
    const C = window.Cesium, v = this.viewer;
    const target = Math.atan2((ahead.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180), ahead.lat - pos.lat);
    if (this.heading == null) this.heading = target;
    let d = target - this.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    this.heading += d * 0.25;
    this.dot.position = C.Cartesian3.fromDegrees(pos.lon, pos.lat);
    v.camera.setView({
      destination: C.Cartesian3.fromDegrees(pos.lon, pos.lat, 1200),
      orientation: { heading: this.heading, pitch: -Math.PI / 2, roll: 0 },
    });
    v.scene.requestRender();
  }

  destroy() {
    try { this.viewer?.destroy(); } catch (e) { /* nada */ }
    this.viewer = null;
  }
}
