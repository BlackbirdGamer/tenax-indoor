// Lector mínimo de teselas vectoriales (Mapbox Vector Tile, protobuf) sin dependencias.
// Devuelve { capa: [{ type, props, geom }] } con geom en coordenadas de tesela (0..extent).
//   type 1 = puntos, 2 = líneas, 3 = polígonos (geom = lista de anillos; el primero de cada polígono
//   es el exterior, con área positiva en coordenadas de tesela).

class Reader {
  constructor(buf) { this.b = new Uint8Array(buf); this.dv = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength); this.p = 0; }
  varint() {
    let r = 0, s = 1, c;
    do { c = this.b[this.p++]; r += (c & 0x7f) * s; s *= 128; } while (c & 0x80);
    return r;
  }
  skip(wire) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.p += 8;
    else if (wire === 2) this.p += this.varint();
    else if (wire === 5) this.p += 4;
    else throw new Error('MVT: tipo de campo desconocido');
  }
  bytes() { const n = this.varint(); const s = this.p; this.p += n; return [s, this.p]; }
  end() { const n = this.varint(); return this.p + n; } // fin de un mensaje anidado (sin saltarlo)
  string() { const [s, e] = this.bytes(); return new TextDecoder().decode(this.b.subarray(s, e)); }
  packed() { const e = this.end(); const out = []; while (this.p < e) out.push(this.varint()); return out; }
}

const zz = (n) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);

function value(r, end) {
  let v = null;
  while (r.p < end) {
    const tag = r.varint(), f = tag >> 3, w = tag & 7;
    if (f === 1) v = r.string();
    else if (f === 2) { v = r.dv.getFloat32(r.p, true); r.p += 4; }
    else if (f === 3) { v = r.dv.getFloat64(r.p, true); r.p += 8; }
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) v = zz(r.varint());
    else if (f === 7) v = !!r.varint();
    else r.skip(w);
  }
  return v;
}

function geometry(cmds, type) {
  const rings = [];
  let x = 0, y = 0, cur = null;
  for (let i = 0; i < cmds.length;) {
    const c = cmds[i++], id = c & 7, count = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < count; k++) {
        x += zz(cmds[i++]); y += zz(cmds[i++]);
        if (id === 1) { cur = []; rings.push(cur); }
        cur.push(x, y);
      }
    } else if (id === 7 && cur) {
      cur.push(cur[0], cur[1]);
    }
  }
  if (type !== 3) return rings;
  // Agrupar anillos en polígonos: exterior (área > 0) seguido de sus huecos
  const polys = [];
  for (const ring of rings) {
    let a = 0;
    for (let k = 0; k + 3 < ring.length; k += 2) a += ring[k] * ring[k + 3] - ring[k + 2] * ring[k + 1];
    if (a > 0 || !polys.length) polys.push([ring]); else polys[polys.length - 1].push(ring);
  }
  return polys;
}

export function decodeMvt(buf) {
  const r = new Reader(buf);
  const out = {};
  while (r.p < r.b.length) {
    const tag = r.varint();
    if (tag >> 3 !== 3) { r.skip(tag & 7); continue; }
    const lend = r.end();
    let name = '', extent = 4096;
    const keys = [], vals = [], feats = [];
    while (r.p < lend) {
      const t = r.varint(), f = t >> 3;
      if (f === 1) name = r.string();
      else if (f === 2) {
        const fend = r.end();
        const feat = { type: 0, tags: [], cmds: [] };
        while (r.p < fend) {
          const t2 = r.varint(), f2 = t2 >> 3;
          if (f2 === 2) feat.tags = r.packed();
          else if (f2 === 3) feat.type = r.varint();
          else if (f2 === 4) feat.cmds = r.packed();
          else r.skip(t2 & 7);
        }
        feats.push(feat);
      } else if (f === 3) keys.push(r.string());
      else if (f === 4) { const vend = r.end(); vals.push(value(r, vend)); }
      else if (f === 5) extent = r.varint();
      else r.skip(t & 7);
    }
    out[name] = feats.map((ft) => {
      const props = {};
      for (let i = 0; i + 1 < ft.tags.length; i += 2) props[keys[ft.tags[i]]] = vals[ft.tags[i + 1]];
      return { type: ft.type, props, geom: geometry(ft.cmds, ft.type), extent };
    });
  }
  return out;
}
