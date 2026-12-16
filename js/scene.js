// Vista 3D con CesiumJS: Google Photorealistic 3D Tiles (si hay clave) o relieve + satélite.
/* global Cesium */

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
    this.camMode = 'chase';
    this.failed = 0;
  }

  // chase = detrás del ciclista, drone = alto y lejos, free = cámara libre con el ratón o el dedo
  setCameraMode(m) {
    this.camMode = m;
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
    v.scene.globe.depthTestAgainstTerrain = true;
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
          { maximumScreenSpaceError: 8, showCreditsOnScreen: true }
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

  setRoute(route) {
    const v = this.viewer;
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
    this.heading = null;
    this.heightOffset = null;
  }

  // Altura del suelo bajo el punto (malla 3D o relieve)
  _groundHeight(lat, lon) {
    const s = this.viewer.scene;
    const c = Cesium.Cartographic.fromDegrees(lon, lat);
    if (this.mode === 'google' && s.sampleHeightSupported) {
      const h = s.sampleHeight(c, [this.rider, this.routeEntity]);
      if (h !== undefined) return h;
    } else if (this.mode === 'terrain') {
      const h = s.globe.getHeight(c);
      if (h !== undefined) return h;
    }
    return undefined;
  }

  // pos = punto actual; ahead = punto unos metros más adelante (para el rumbo)
  update(pos, ahead) {
    if (!this.viewer) return;
    let h = this._groundHeight(pos.lat, pos.lon);
    if (h !== undefined) {
      const off = h - pos.ele;
      this.heightOffset = this.heightOffset === null ? off : this.heightOffset * 0.9 + off * 0.1;
    }
    const height = pos.ele + (this.heightOffset ?? (this.mode === 'flat' ? -pos.ele : 50)) + 1.2;
    Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, height, undefined, this.riderPos);

    const target = Math.atan2(
      (ahead.lon - pos.lon) * Math.cos((pos.lat * Math.PI) / 180),
      ahead.lat - pos.lat
    );
    if (this.heading === null) this.heading = target;
    let d = target - this.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    this.heading += d * 0.04;
    if (this.camMode === 'free') return; // el usuario mueve la cámara

    this.viewer.camera.lookAt(
      this.riderPos,
      new Cesium.HeadingPitchRange(this.heading, Cesium.Math.toRadians(this.camPitch), this.camRange)
    );
  }

  zoom(delta) { this.camRange = Math.max(20, Math.min(400, this.camRange * (delta > 0 ? 1.15 : 0.87))); }
  tilt(delta) { this.camPitch = Math.max(-80, Math.min(-5, this.camPitch + delta)); }

  flyOverview(route) {
    const rect = Cesium.Rectangle.fromDegrees(
      Math.min(...route.lon), Math.min(...route.lat), Math.max(...route.lon), Math.max(...route.lat)
    );
    this.viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
    this.viewer.camera.flyTo({ destination: rect, duration: 1.5 });
  }
}
