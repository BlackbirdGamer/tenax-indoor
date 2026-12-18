// Exporta la sesión en FIT (formato nativo de Garmin). Garmin Connect y Strava lo importan siempre,
// con potencia, cadencia, pulso, ruta y altitud, y la marcan como «ciclismo virtual».

const FIT_EPOCH = 631065600; // 31-12-1989 00:00 UTC en segundos Unix
const T = { enum: [0x00, 1], u8: [0x02, 1], u16: [0x84, 2], s32: [0x85, 4], u32: [0x86, 4], u32z: [0x8c, 4] };
const INVALID = { enum: 0xff, u8: 0xff, u16: 0xffff, s32: 0x7fffffff, u32: 0xffffffff, u32z: 0 };

// Mensajes usados: [número global, [[campo, tipo, clave], …]]
const MSG = {
  file_id: [0, [[0, 'enum', 'type'], [1, 'u16', 'manufacturer'], [2, 'u16', 'product'], [3, 'u32z', 'serial'], [4, 'u32', 'created']]],
  event: [21, [[253, 'u32', 'ts'], [0, 'enum', 'event'], [1, 'enum', 'type']]],
  record: [20, [[253, 'u32', 'ts'], [0, 's32', 'lat'], [1, 's32', 'lon'], [2, 'u16', 'alt'], [3, 'u8', 'hr'], [4, 'u8', 'cad'], [5, 'u32', 'dist'], [6, 'u16', 'speed'], [7, 'u16', 'power']]],
  lap: [19, [[253, 'u32', 'ts'], [0, 'enum', 'event'], [1, 'enum', 'type'], [2, 'u32', 'start'], [7, 'u32', 'elapsed'], [8, 'u32', 'timer'], [9, 'u32', 'dist'],
    [13, 'u16', 'avgSpeed'], [14, 'u16', 'maxSpeed'], [15, 'u8', 'avgHr'], [16, 'u8', 'maxHr'], [17, 'u8', 'avgCad'], [19, 'u16', 'avgPower'], [20, 'u16', 'maxPower'], [21, 'u16', 'ascent'], [25, 'enum', 'sport'], [39, 'enum', 'subSport']]],
  session: [18, [[253, 'u32', 'ts'], [0, 'enum', 'event'], [1, 'enum', 'type'], [2, 'u32', 'start'], [5, 'enum', 'sport'], [6, 'enum', 'subSport'], [7, 'u32', 'elapsed'], [8, 'u32', 'timer'], [9, 'u32', 'dist'],
    [11, 'u16', 'kcal'], [14, 'u16', 'avgSpeed'], [15, 'u16', 'maxSpeed'], [16, 'u8', 'avgHr'], [17, 'u8', 'maxHr'], [18, 'u8', 'avgCad'], [20, 'u16', 'avgPower'], [21, 'u16', 'maxPower'], [22, 'u16', 'ascent'], [25, 'u16', 'firstLap'], [26, 'u16', 'numLaps']]],
  activity: [34, [[253, 'u32', 'ts'], [0, 'u32', 'timer'], [1, 'u16', 'sessions'], [2, 'enum', 'type'], [3, 'enum', 'event'], [4, 'enum', 'evType'], [5, 'u32', 'local']]],
};

const CRC_TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
function crc16(bytes, crc = 0) {
  for (const b of bytes) {
    let t = CRC_TABLE[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ CRC_TABLE[b & 0xf];
    t = CRC_TABLE[crc & 0xf]; crc = (crc >> 4) & 0x0fff; crc = crc ^ t ^ CRC_TABLE[(b >> 4) & 0xf];
  }
  return crc;
}

class Writer {
  constructor() { this.buf = new Uint8Array(1 << 16); this.n = 0; this.local = {}; }
  grow(k) { if (this.n + k <= this.buf.length) return; const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k)); b.set(this.buf); this.buf = b; }
  put(v, size) { this.grow(size); for (let i = 0; i < size; i++) this.buf[this.n++] = (v >>> (8 * i)) & 0xff; }
  msg(name, data) {
    const [global, fields] = MSG[name];
    let l = this.local[name];
    if (l === undefined) {
      l = this.local[name] = Object.keys(this.local).length;
      this.put(0x40 | l, 1); this.put(0, 1); this.put(0, 1); this.put(global, 2); this.put(fields.length, 1);
      for (const [num, type] of fields) { this.put(num, 1); this.put(T[type][1], 1); this.put(T[type][0], 1); }
    }
    this.put(l, 1);
    for (const [, type, key] of fields) {
      const v = data[key];
      const ok = v !== undefined && v !== null && Number.isFinite(v);
      this.put(ok ? Math.round(v) : INVALID[type], T[type][1]);
    }
  }
  bytes() {
    const data = this.buf.subarray(0, this.n);
    const h = new Uint8Array(14);
    const dv = new DataView(h.buffer);
    h[0] = 14; h[1] = 0x20; dv.setUint16(2, 2132, true); dv.setUint32(4, data.length, true);
    h.set([46, 70, 73, 84], 8); // ".FIT"
    dv.setUint16(12, crc16(h.subarray(0, 12)), true);
    const out = new Uint8Array(14 + data.length + 2);
    out.set(h); out.set(data, 14);
    const c = crc16(data, crc16(h));
    out[out.length - 2] = c & 0xff; out[out.length - 1] = c >> 8;
    return out;
  }
}

const fitTs = (ms) => Math.floor(ms / 1000) - FIT_EPOCH;
const semi = (deg) => (Number.isFinite(deg) ? Math.round((deg * 2 ** 31) / 180) : undefined);
const pos = (v) => (v > 0 ? v : undefined);

// samples: los de stats.sec (uno por segundo) · extra: { kcal, ascent }
export function buildFit(samples, { startTime, kcal, ascent, altShift = 0 } = {}) {
  const w = new Writer();
  const t0 = startTime ?? samples[0]?.t ?? Date.now();
  const last = samples[samples.length - 1];
  const tEnd = last ? last.t : t0;
  const elapsed = Math.max(0, (tEnd - t0) / 1000);
  const fin = (k) => samples.map((s) => s[k]).filter((v) => Number.isFinite(v) && v > 0);
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : undefined);
  const max = (a) => (a.length ? a.reduce((x, y) => (y > x ? y : x), 0) : undefined);
  const P = fin('power'), H = fin('hr'), C = fin('cadence'), V = fin('speed');
  const dist = last?.distance ?? 0;
  let up = ascent;
  if (!Number.isFinite(up)) { up = 0; for (let i = 1; i < samples.length; i++) { const d = samples[i].ele - samples[i - 1].ele; if (d > 0) up += d; } }

  w.msg('file_id', { type: 4, manufacturer: 255, product: 1, serial: 12345, created: fitTs(t0) });
  w.msg('event', { ts: fitTs(t0), event: 0, type: 0 }); // temporizador: inicio
  for (const s of samples) {
    w.msg('record', {
      ts: fitTs(s.t), lat: semi(s.lat), lon: semi(s.lon),
      alt: Number.isFinite(s.ele) ? Math.max(0, Math.min(65534, (s.ele + altShift + 500) * 5)) : undefined, // altShift: ver sessionFit
      hr: pos(s.hr), cad: Number.isFinite(s.cadence) ? Math.min(254, s.cadence) : undefined,
      dist: Number.isFinite(s.distance) ? s.distance * 100 : undefined,
      speed: Number.isFinite(s.speed) ? Math.min(65.5, s.speed) * 1000 : undefined,
      power: Number.isFinite(s.power) ? Math.max(0, s.power) : undefined,
    });
  }
  w.msg('event', { ts: fitTs(tEnd), event: 0, type: 4 }); // temporizador: parada
  const sum = {
    ts: fitTs(tEnd), start: fitTs(t0), elapsed: elapsed * 1000, timer: elapsed * 1000, dist: dist * 100,
    avgSpeed: elapsed ? (dist / elapsed) * 1000 : undefined, maxSpeed: V.length ? Math.min(65.5, max(V)) * 1000 : undefined,
    avgHr: avg(H), maxHr: max(H), avgCad: avg(C), avgPower: avg(P), maxPower: max(P), ascent: up,
    sport: 2, subSport: 58, // ciclismo · actividad virtual
  };
  w.msg('lap', { ...sum, event: 9, type: 1 });
  w.msg('session', { ...sum, event: 8, type: 1, kcal, firstLap: 0, numLaps: 1 });
  const tzOff = -new Date(tEnd).getTimezoneOffset() * 60;
  w.msg('activity', { ts: fitTs(tEnd), timer: elapsed * 1000, sessions: 1, type: 0, event: 26, evType: 1, local: fitTs(tEnd) + tzOff });
  return w.bytes();
}
