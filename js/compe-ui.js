// Tarjeta «Carrera y grupeta» de la ruta elegida (compe.js): modo, tiempo objetivo con los tres ritmos recomendados,
// participantes, nivel, país y grupeta. Lo elegido se guarda y se recuerda para la próxima ruta.
import { loadCfg, saveCfg, paces, simulate, LEVELS, COUNTRIES, countryName, fmtHM, parseGoal } from './compe.js?v=203';

export function initCompeUI({ $, getRoute, getMe }) {
  if (!$('cp')) return null;
  const cfg = loadCfg();
  let pcs = null, pcsKey = '', workout = false;
  $('cp-country').innerHTML = COUNTRIES.map((c) => `<option value="${c.code}">${c.name}</option>`).join('');

  const save = () => saveCfg(cfg);
  const goal = () => (cfg.pace === 'own' ? cfg.goal : cfg.pace === 'none' ? realTime() : pcs?.find((p) => p.id === cfg.pace)?.time) || pcs?.[1]?.time || 0;
  // sin objetivo: el tiempo que harías de verdad con tu FTP (entre el ritmo medio y el rápido)
  const realTime = () => (pcs ? Math.round((pcs[1].time + pcs[2].time) / 2) : 0);
  const noGoal = () => cfg.pace === 'none';

  // vatios que harían falta para acabar en T segundos (búsqueda por bisección con la misma física)
  function wattsFor(T) {
    const r = getRoute(), me = getMe();
    if (!r || !T) return 0;
    let lo = me.ftp * 0.2, hi = me.ftp * 3;
    for (let k = 0; k < 14; k++) {
      const m = Math.sqrt(lo * hi);
      if (simulate(r, m, { kg: me.kg, bikeKg: me.bikeKg }).time > T) lo = m; else hi = m;
    }
    return Math.round(Math.sqrt(lo * hi));
  }

  function refresh() {
    const r = getRoute(), me = getMe();
    const key = r ? `${r.name}|${r.total}|${r.gain}|${me.ftp}|${me.kg}|${me.bikeKg}` : '';
    if (r && key !== pcsKey) { pcsKey = key; pcs = paces(r, me); }
    render();
  }

  function render() {
    const me = getMe();
    const mode = workout ? 'off' : cfg.mode;
    for (const b of document.querySelectorAll('#cp [data-cpm]')) {
      b.setAttribute('aria-pressed', String(b.dataset.cpm === mode));
      b.disabled = workout && b.dataset.cpm !== 'off';
    }
    $('cp-wk').hidden = !workout;
    const race = mode === 'race', group = mode === 'group';
    $('cp-goal-box').hidden = !race;
    $('cp-race-opts').hidden = !race;
    $('cp-scope-f').hidden = !race;
    $('cp-who').hidden = !race && !group;
    $('cp-group-row').hidden = !race && !group;
    $('cp-n').value = String(cfg.n);
    $('cp-level').value = cfg.level;
    $('cp-level').closest('.fld').hidden = noGoal();
    $('cp-scope').value = cfg.scope;
    $('cp-country').value = cfg.country;
    // en «Solo mi grupeta» al menos un compañero
    const gOpt = $('cp-group').querySelector('option[value="0"]');
    gOpt.hidden = gOpt.disabled = group;
    if (group && cfg.group < 1) cfg.group = 3;
    $('cp-group').value = String(Math.min(5, cfg.group));
    if (race && pcs) {
      $('cp-goal-txt').innerHTML = `¿En cuánto quieres acabar? Ritmos calculados con tu FTP (<b>${me.ftp} W</b>), tu peso, la distancia y el desnivel, sin ERG.`;
      $('cp-paces').innerHTML = pcs.map((p) => `<button type="button" class="cp-pace" data-pace="${p.id}" aria-pressed="${cfg.pace === p.id}">
        <span class="cp-pl">${p.label}</span><b>${fmtHM(p.time)}</b><small>${p.w} W · ${Math.round(p.f * 100)} % FTP</small></button>`).join('') +
        `<button type="button" class="cp-pace cp-none" data-pace="none" aria-pressed="${noGoal()}"><span class="cp-pl">Sin objetivo</span><b>?</b><small>rivales a tu nivel real</small></button>`;
      if (cfg.pace === 'own' && cfg.goal) $('cp-goal').value = fmtHM(cfg.goal);
      else $('cp-goal').value = '';
    }
    $('cp-note').innerHTML = note(mode);
  }

  function note(mode) {
    const cn = countryName(cfg.country), g = cfg.group | 0;
    const mates = g ? `${g === 1 ? 'Tu compañero' : `Tus ${g} compañeros`} de grupeta (de ${cn} y con tu misma equipación) ${g === 1 ? 'irá' : 'irán'} a tu ritmo a tu alrededor y en meta te ${g === 1 ? 'deja' : 'dejan'} pasar primero.` : '';
    if (mode === 'off') return workout ? '' : 'Sales tú solo, como siempre.';
    if (mode === 'group') return mates + ' Sin rivales.';
    const T = goal();
    if (!T) return 'Elige un ritmo o escribe tu tiempo.';
    if (noGoal()) {
      const n = cfg.n, rivals = Math.max(1, n - 1 - g);
      return `<b>Sin objetivo.</b> Con tu FTP harías esta ruta en unas <b>${fmtHM(T)}</b>: los rivales van a ese nivel, entre Normal y Difícil (alguno algo más rápido). Rueda a tu aire: si vas fuerte adelantarás y si aflojas te adelantarán. ` +
        `Sois ${n}: tú, ${g ? `${g} de tu grupeta y ` : ''}${rivals} rivales ${cfg.scope === 'country' ? `de ${cn}` : 'de todo el mundo'}.` + (mates ? ' ' + mates : '');
    }
    const lv = LEVELS[cfg.level];
    const n = cfg.n, rivals = Math.max(1, n - 1 - g);
    const best = cfg.level === 'extreme' ? 'Hasta 3 rivales llegarán por debajo de tu objetivo.'
      : `Si acabas en <b>${fmtHM(T)}</b> o menos, ganas.`;
    const last = { easy: 1.5, normal: 1.28, hard: 1.12, extreme: 1.08 }[cfg.level];
    let txt = `<b>Objetivo ${fmtHM(T)}</b> · nivel ${lv.name}: ${lv.desc}. ${best} El último llegará hacia las ${fmtHM(T * last)}. ` +
      `Sois ${n}: tú, ${g ? `${g} de tu grupeta y ` : ''}${rivals} rivales ${cfg.scope === 'country' ? `de ${cn}` : 'de todo el mundo'}.`;
    if (mates) txt += ' ' + mates;
    if (cfg.pace === 'own' && pcs) {
      const w = wattsFor(T), ftp = getMe().ftp;
      if (w) txt += ` Para tu tiempo hacen falta unos <b>${w} W</b> de media (${Math.round((w / ftp) * 100)} % de tu FTP)${T < pcs[2].time * 0.97 ? ': ¡más rápido que tu ritmo rápido!' : '.'}`;
    }
    return txt;
  }

  $('cp').addEventListener('click', (e) => {
    const m = e.target.closest('[data-cpm]');
    if (m && !m.disabled) { cfg.mode = m.dataset.cpm; save(); refresh(); return; }
    const p = e.target.closest('[data-pace]');
    if (p) { cfg.pace = p.dataset.pace; save(); render(); }
  });
  $('cp-goal').addEventListener('change', () => {
    const s = parseGoal($('cp-goal').value);
    if (s >= 300) { cfg.pace = 'own'; cfg.goal = s; }
    else if (!$('cp-goal').value.trim()) { if (cfg.pace === 'own') cfg.pace = 'mid'; }
    save(); render();
  });
  for (const [id, k, num] of [['cp-n', 'n', 1], ['cp-level', 'level'], ['cp-scope', 'scope'], ['cp-country', 'country'], ['cp-group', 'group', 1]]) {
    $(id).addEventListener('change', () => { cfg[k] = num ? Number($(id).value) : $(id).value; save(); render(); });
  }

  return {
    refresh,
    setWorkout(on) { workout = !!on; render(); },
    // Visor: siempre hay ciclistas rondando; con la carrera o grupeta elegidas si las hay, si no 20 y sin grupeta
    viewerCfg() {
      const c = { ...cfg, mode: 'race', goal: 0 };
      if (cfg.mode === 'off' || workout) { c.n = Math.max(20, cfg.n); c.group = 0; }
      if (cfg.mode === 'group') { c.n = 20; }
      return c;
    },
    // Lo que vale para la sesión que empieza (null si se rueda solo)
    session() {
      if (workout || cfg.mode === 'off') return null;
      refresh();
      if (cfg.mode === 'group' && cfg.group < 1) return null;
      return { ...cfg, level: noGoal() ? 'auto' : cfg.level, goal: cfg.mode === 'race' ? goal() : 0 };
    },
  };
}
