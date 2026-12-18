// TENAX Live · COMENTARISTA · recuadro en pantalla (pedido del CEO, 18-dic-2026)
// Un micrófono metálico de radio y, a su lado, lo que va diciendo el comentarista sobre un fondo casi
// transparente. El botón «–» lo recoge (queda solo el micrófono, que se ilumina cuando hay algo nuevo) y la
// elección se recuerda. Opcional: leerlo en voz alta con la voz del propio aparato (apagado por defecto).
// Todo va protegido: si algo falla aquí, el directo sigue igual.
import { Comentarista } from './comenta.js?v=9';
import { HITOS } from '../js/hitos.js?v=214c';
import { EMBLEMS } from '../js/emblems.js?v=214';

const MIC = `<svg viewBox="0 0 64 96" aria-hidden="true">
  <defs>
    <linearGradient id="cm-ch" x1="0" x2="1"><stop offset="0" stop-color="#6f757c"/><stop offset=".22" stop-color="#f4f6f8"/><stop offset=".5" stop-color="#aab1b9"/><stop offset=".78" stop-color="#eef1f4"/><stop offset="1" stop-color="#5d636a"/></linearGradient>
    <linearGradient id="cm-dk" x1="0" x2="1"><stop offset="0" stop-color="#2b2f33"/><stop offset=".5" stop-color="#6a7178"/><stop offset="1" stop-color="#24272b"/></linearGradient>
    <clipPath id="cm-cl"><rect x="13" y="5" width="38" height="52" rx="17"/></clipPath>
  </defs>
  <path d="M8 26v20a24 24 0 0 0 48 0V26" fill="none" stroke="url(#cm-dk)" stroke-width="4.5" stroke-linecap="round"/>
  <circle cx="8" cy="34" r="4" fill="url(#cm-ch)" stroke="#3a3e43" stroke-width="1"/><circle cx="56" cy="34" r="4" fill="url(#cm-ch)" stroke="#3a3e43" stroke-width="1"/>
  <rect x="13" y="5" width="38" height="52" rx="17" fill="url(#cm-ch)" stroke="#3a3e43" stroke-width="1.5"/>
  <g clip-path="url(#cm-cl)" stroke="#33373c" stroke-width="2.6" opacity=".82"><path d="M13 14h38M13 20.5h38M13 27h38M13 40h38M13 46.5h38M13 53h38"/></g>
  <rect x="13" y="30" width="38" height="7" fill="#4b5320" stroke="#2f3a14" stroke-width="1"/>
  <path d="M32 5v52" stroke="url(#cm-dk)" stroke-width="3.2"/>
  <path d="M19 12c2-3 6-5 9-5" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7" fill="none"/>
  <rect x="28.5" y="70" width="7" height="14" fill="url(#cm-ch)" stroke="#3a3e43" stroke-width="1"/>
  <rect x="25" y="66" width="14" height="6" rx="2" fill="url(#cm-dk)"/>
  <path d="M14 92c0-5 8-8 18-8s18 3 18 8z" fill="url(#cm-ch)" stroke="#3a3e43" stroke-width="1.2"/>
</svg>`;

export function initComenta({ $ }) {
  const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { console.warn('Comentarista', e); } };
  const box = $('cmt'), list = $('cmt-list'), mic = $('cmt-mic');
  let eng = null, key = '', clock = null, rate = 1, fresh = 0;
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } return null; };
  mic.insertAdjacentHTML('afterbegin', MIC);

  // ---- recoger / desplegar ----
  const setMin = (min, save) => {
    box.classList.toggle('min', min);
    mic.setAttribute('aria-expanded', String(!min));
    mic.title = min ? 'Abrir el comentarista' : 'Comentarista';
    if (!min) { fresh = 0; mic.classList.remove('new'); }
    if (save) ls('tenax.live.cmt', min ? 'min' : 'open');
  };
  setMin(ls('tenax.live.cmt') === 'min', false);
  $('cmt-min').onclick = safe(() => setMin(true, true));
  mic.onclick = safe(() => setMin(!box.classList.contains('min'), true));

  // ---- voz (la del aparato, sin servicios externos) ----
  const synth = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null;
  const vb = $('cmt-voz');
  let voz = false;
  const setVoz = (on, save) => {
    voz = !!on && !!synth;
    vb.setAttribute('aria-pressed', String(voz)); vb.textContent = voz ? '🔊' : '🔇';
    vb.title = voz ? 'Voz activada: toca para silenciar' : 'Leer los comentarios en voz alta';
    if (!voz && synth) synth.cancel();
    if (save) ls('tenax.live.cmt.voz', voz ? '1' : '0');
  };
  if (!synth) vb.hidden = true;
  setVoz(false, false); // siempre empieza en silencio: los navegadores no dejan hablar sin un toque, y nadie espera que la página suene sola
  vb.onclick = safe(() => { setVoz(!voz, true); if (voz) speak('Comentarista en voz alta.'); });
  function speak(tx) {
    if (!voz || !synth) return;
    if (synth.speaking || synth.pending) synth.cancel(); // un comentario nuevo no se pone a la cola del anterior
    const u = new SpeechSynthesisUtterance(tx.replace(/km\/h/g, 'kilómetros por hora').replace(/ km\b/g, ' kilómetros').replace(/(\d) m\b/g, '$1 metros').replace(/ %/g, ' por ciento').replace(/ W\b/g, ' vatios').replace(/ ppm\b/g, ' pulsaciones').replace(/ rpm\b/g, ' pedaladas por minuto'));
    u.lang = 'es-ES'; u.rate = 1.05;
    const v = synth.getVoices().find((x) => /^es[-_]ES/i.test(x.lang)) || synth.getVoices().find((x) => /^es/i.test(x.lang));
    if (v) u.voice = v;
    synth.speak(u);
  }

  // Dos comentaristas: uno narra (tono oscuro) y el otro comenta (tono claro)
  const WHO = { n: 'Narrador', c: 'Comentarista' };
  function show(c) {
    list.textContent = ''; // solo el último comentario: el recuadro no debe tapar el 3D
    for (const part of c.parts || [{ who: 'n', text: c.text }]) {
      const li = document.createElement('li'), b = document.createElement('b');
      li.className = 'w-' + part.who + (c.pri >= 3 && part.who === 'n' ? ' hot' : '');
      b.textContent = WHO[part.who] || WHO.n;
      li.append(b, document.createTextNode(part.text));
      list.prepend(li);
    }
    while (list.children.length > 3) list.lastChild.remove();
    if (box.classList.contains('min')) { fresh++; mic.classList.add('new'); }
    mic.classList.remove('talk'); void mic.offsetWidth; mic.classList.add('talk');
    speak(c.text);
  }
  const now = () => (clock ? clock() : Date.now() / 1000);
  const tick = safe(() => {
    if (!eng || box.hidden) return;
    const c = eng.poll(now(), performance.now() / 1000, Date.now());
    if (c) show(c);
  });
  setInterval(tick, 1000);

  // Estudio automático del recorrido (comenta-estudio.js): se carga aparte y, si falla, se comenta sin él.
  let estudio = null;
  const estudia = safe((o, e) => {
    estudio?.stop(); estudio = null;
    if (o.mode === 'out' || o.planet || !(o.pts?.length > 1)) return;
    import('./comenta-estudio.js?v=9').then((m) => {
      if (eng !== e) return;
      estudio = m.estudiar(o.pts, { pos: () => e.prev?.d || 0, onUpdate: safe((list, st) => { if (eng === e) e.setLugares(list, st.done, now()); }) });
    }).catch((err) => console.warn('Comentarista: estudio del recorrido no disponible', err));
  });

  return {
    // Empieza (o sigue, si es el mismo directo que vuelve tras un corte). o: { id, mode, name, routeName, total, pts, race, planet, clock, rate }
    start: safe((o) => {
      const k = [o.id, o.mode, o.routeName, o.total, o.race?.start || 0, o.name].join('|');
      clock = o.clock || null; rate = o.rate || 1;
      box.hidden = false;
      if (eng && k === key && !eng.ended) { eng.conn(true, now()); return; }
      key = k; list.textContent = '';
      eng = new Comentarista({ seed: (o.id || o.name || '') + new Date().toDateString(), hitos: [HITOS, EMBLEMS], rate });
      eng.start({ mode: o.mode, name: o.name, routeName: o.routeName, total: o.total, pts: o.pts, race: o.race, planet: o.planet }, now());
      estudia(o, eng);
    }),
    sample: safe((s) => { eng?.sample(s, now(), Date.now()); }),
    place: safe((town, street) => { eng?.place(town, street, now()); }),
    cheer: safe(() => { eng?.cheer(now()); }),
    conn: safe((ok) => { eng?.conn(ok, now()); }),
    end: safe(() => { eng?.end(now()); tick(); }),
    reset: safe(() => { estudio?.stop(); estudio = null; eng = null; key = ''; box.hidden = true; list.textContent = ''; if (synth) synth.cancel(); }),
    get engine() { return eng; },
  };
}
