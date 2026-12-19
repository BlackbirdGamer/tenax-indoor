// Carrera con rivales simulados y grupeta (un «falso online»).
// Antes de salir, el usuario elige en cuánto quiere acabar (con tres ritmos recomendados según su FTP, su peso, la
// distancia y el desnivel), cuántos rivales salen (10 a 50), su nivel y si son de su país o de todo el mundo, y hasta
// 5 compañeros de grupeta vestidos como él que le rodean, van a su ritmo y en meta le dejan pasar primero.
// Cada rival tiene su tiempo final según el nivel: si el usuario clava su objetivo, gana (salvo en «Extremo», donde de
// 1 a 3 rivales acaban por debajo). Los rivales ruedan con la misma física que el usuario (más lentos en las subidas,
// más rápidos en las bajadas), cada uno con su estilo (escalador, rodador o regular): por eso se adelantan unos a
// otros por el camino. Todo se calcula al salir: el tiempo en que cada rival pasa por cada punto de la ruta.
import { BikePhysics } from './physics.js?v=218';
import { ITEMS, ITEM, brandName } from './shop-data.js?v=218';

const KEY = 'rodillo3d.compe';
export const LEVELS = {
  easy: { name: 'Fácil', desc: 'los rivales van bastante más lentos que tu objetivo' },
  normal: { name: 'Normal', desc: 'los mejores llegan un poco por detrás de tu objetivo' },
  hard: { name: 'Difícil', desc: 'los primeros llegan pegados a tu objetivo: hay que clavarlo' },
  extreme: { name: 'Extremo', desc: 'de 1 a 3 rivales acaban por debajo de tu objetivo' },
  auto: { name: 'Automático', desc: 'entre Normal y Difícil, alrededor del tiempo que harías con tu FTP' },
};
const DEF = { mode: 'off', n: 20, level: 'normal', scope: 'world', country: '', group: 0, pace: 'mid', goal: 0 };

export function loadCfg() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* nada */ }
  const out = { ...DEF, ...c };
  if (!COUNTRY[out.country]) out.country = guessCountry();
  return out;
}
export function saveCfg(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
function guessCountry() {
  for (const l of navigator.languages || [navigator.language || '']) {
    const m = /[-_]([A-Za-z]{2})\b/.exec(l || '');
    if (m && COUNTRY[m[1].toUpperCase()]) return m[1].toUpperCase();
  }
  return 'ES';
}

// ---------- Países y nombres ----------
// [código, nombre, código de 3 letras (como en las clasificaciones), nombres, apellidos]
const C = [
  ['ES', 'España', 'ESP', 'Javier Sergio Pablo Álvaro Daniel Adrián Carlos Iván Rubén Diego Marcos Hugo Alejandro Raúl Jorge Víctor Lucía Marta Laura Paula Elena Sara Irene Nuria Andrea Cristina', 'García Martínez López Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Muñoz Álvarez Romero Navarro Torres Domínguez Gil Vázquez Serrano Ramos Blanco Molina Morales Ortega Delgado Castro Ortiz Rubio Marín Sanz Iglesias Medina Garrido Cortés Castillo Santos Lozano Guerrero Cano Prieto Méndez Cruz Calvo Gallego Vidal León Herrera Márquez Peña Flores Cabrera Campos Vega Fuentes Carrasco Diez Caballero Reyes Nieto Aguilar Pascual Santana Herrero Montero Lorenzo Hidalgo Giménez Ibáñez Ferrer Durán Santiago Benítez Mora Vicente Vargas Arias Carmona Crespo Román Pastor Soto Sáez Velasco Moya Soler Parra Esteban Bravo Gallardo Rojas'],
  ['FR', 'Francia', 'FRA', 'Julien Thomas Nicolas Romain Maxime Antoine Pierre Lucas Hugo Mathieu Clément Baptiste Camille Léa Manon Chloé Pauline Juliette', 'Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel Garnier Faure Rousseau Blanc Guerin Muller Henry Roussel Fournier Girard Bonnet Lambert Fontaine Chevalier Mercier Vincent'],
  ['IT', 'Italia', 'ITA', 'Marco Luca Andrea Matteo Davide Simone Alessandro Lorenzo Giacomo Filippo Stefano Paolo Giulia Chiara Francesca Sara Elisa Martina', 'Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti De Luca Mancini Costa Giordano Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone'],
  ['DE', 'Alemania', 'GER', 'Lukas Jonas Leon Felix Maximilian Paul Tobias Jan Niklas Florian Sebastian Moritz Anna Lena Laura Julia Sophie Katharina', 'Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Schäfer Koch Bauer Richter Klein Wolf Schröder Neumann Schwarz Zimmermann Braun Krüger Hofmann Hartmann Lange Werner Krause Lehmann Köhler'],
  ['NL', 'Países Bajos', 'NED', 'Daan Sem Bram Lars Thijs Ruben Jesse Tim Niels Koen Stijn Joris Sanne Lotte Femke Anouk Fleur Iris', 'de Jong Jansen de Vries van den Berg van Dijk Bakker Visser Smit Meijer de Boer Mulder de Groot Bos Vos Peters Hendriks van Leeuwen Dekker Brouwer de Wit Dijkstra Smits de Graaf van der Meer Kok Jacobs'],
  ['BE', 'Bélgica', 'BEL', 'Wout Remco Jasper Tim Arnaud Thibau Victor Jens Pieter Lander Kobe Senne Lotte Julie Shari Kim Fien Marthe', 'Peeters Janssens Maes Jacobs Mertens Willems Claes Goossens Wouters De Smet Dubois Lambert Dupont Martens Vermeulen Hermans Pauwels Aerts Desmet Van Damme Declercq Leroy Vandenberghe Michiels'],
  ['PT', 'Portugal', 'POR', 'João Rui Tiago Pedro Miguel Nuno Diogo André Ricardo Bruno Hugo Gonçalo Ana Inês Beatriz Mariana Joana Rita', 'Silva Santos Ferreira Pereira Oliveira Costa Rodrigues Martins Jesus Sousa Fernandes Gonçalves Gomes Lopes Marques Alves Almeida Ribeiro Pinto Carvalho Teixeira Moreira Correia Mendes Nunes Soares Vieira'],
  ['GB', 'Reino Unido', 'GBR', 'James Oliver Harry Thomas George Jack Charlie Tom Sam Ben Adam Owen Emily Sophie Lucy Charlotte Hannah Amy', 'Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke Hughes Edwards Turner Hill Moore Cooper Ward Morris'],
  ['IE', 'Irlanda', 'IRL', 'Seán Conor Cian Oisín Darragh Eoin Ciarán Niall Rory Ben Aoife Niamh Siobhán Ciara Orla', 'Murphy Kelly O\'Sullivan Walsh Smith O\'Brien Byrne Ryan O\'Connor O\'Neill Doyle McCarthy Gallagher Doherty Kennedy Lynch Murray Quinn Moore McLoughlin Healy Dunne'],
  ['US', 'Estados Unidos', 'USA', 'Michael Ryan Tyler Kyle Brandon Matt Josh Chris Andrew Austin Logan Jake Emma Olivia Ashley Megan Taylor Kayla', 'Johnson Williams Miller Davis Anderson Wilson Moore Jackson White Harris Martin Thompson Young Allen King Scott Baker Nelson Carter Mitchell Roberts Turner Phillips Campbell Parker Evans Collins Stewart'],
  ['CO', 'Colombia', 'COL', 'Nairo Rigoberto Egan Sergio Esteban Daniel Andrés Juan Camilo Santiago Felipe Fernando Valentina Laura Daniela Natalia Juliana', 'Quintana Urán Bernal Higuita Chaves Henao Rodríguez Gómez Rojas Pardo Restrepo Ospina Cárdenas Vargas Cifuentes Arango Montoya Zapata Osorio Muñoz Castaño'],
  ['MX', 'México', 'MEX', 'Isaac José Luis Juan Carlos Ulises Eder Ignacio Rodrigo Emiliano Mariana Ximena Fernanda Valeria Daniela', 'Hernández García Martínez López González Pérez Rodríguez Sánchez Ramírez Cruz Flores Gómez Morales Vázquez Reyes Jiménez Torres Díaz Gutiérrez Ruiz Mendoza Aguilar Ortiz Castillo'],
  ['AR', 'Argentina', 'ARG', 'Facundo Matías Santiago Nicolás Gonzalo Agustín Lucas Martín Tomás Franco Julieta Camila Florencia Agustina Sofía', 'González Rodríguez Gómez Fernández López Díaz Martínez Pérez Romero Sosa Álvarez Torres Ruiz Ramírez Flores Benítez Acosta Medina Herrera Suárez Aguirre Giménez'],
  ['DK', 'Dinamarca', 'DEN', 'Jonas Mads Mikkel Magnus Kasper Rasmus Søren Anders Frederik Emil Mathias Cecilie Emma Ida Freja Laura', 'Nielsen Jensen Hansen Pedersen Andersen Christensen Larsen Sørensen Rasmussen Jørgensen Petersen Madsen Kristensen Olsen Thomsen Poulsen Johansen Møller Mortensen Vingegaard'],
  ['NO', 'Noruega', 'NOR', 'Tobias Kristoffer Alexander Sondre Markus Andreas Martin Even Erlend Sindre Ingrid Nora Thea Silje Maren', 'Hansen Johansen Olsen Larsen Andersen Pedersen Nilsen Kristiansen Jensen Karlsen Johnsen Pettersen Eriksen Berg Haugen Hagen Bakken Lie Halvorsen Dahl'],
  ['SE', 'Suecia', 'SWE', 'Erik Oskar Lucas William Axel Viktor Filip Gustav Johan Anton Emil Elsa Alva Maja Ebba Saga', 'Andersson Johansson Karlsson Nilsson Eriksson Larsson Olsson Persson Svensson Gustafsson Pettersson Jonsson Jansson Hansson Bengtsson Lindberg Lindqvist Berg Lundberg Holm'],
  ['CH', 'Suiza', 'SUI', 'Luca Noah Nino Marc Stefan Silvan Fabian Reto Mauro Gino Lena Marlen Jolanda Elise Noemi', 'Müller Meier Schmid Keller Weber Huber Schneider Meyer Steiner Fischer Gerber Brunner Baumann Frei Zimmermann Moser Widmer Wyss Graf Roth'],
  ['AT', 'Austria', 'AUT', 'Felix Patrick Gregor Lukas Marco Michael Hermann Stefan Markus Florian Anna Laura Lisa Julia Christina', 'Gruber Huber Bauer Wagner Müller Pichler Steiner Moser Mayer Hofer Leitner Berger Fuchs Eder Fischer Schmid Winkler Weber Schwarz Maier Konrad Großschartner'],
  ['PL', 'Polonia', 'POL', 'Michał Rafał Jakub Kamil Tomasz Paweł Łukasz Bartosz Maciej Piotr Kasia Agnieszka Anna Magdalena Zuzanna', 'Nowak Kowalski Wiśniewski Wójcik Kowalczyk Kamiński Lewandowski Zieliński Szymański Woźniak Dąbrowski Kozłowski Mazur Jankowski Kwiatkowski Majka Krawczyk Piotrowski'],
  ['SI', 'Eslovenia', 'SLO', 'Tadej Primož Matej Jan Luka Domen Žiga Matic Gal Anže Urša Eugenija Nika Maja', 'Novak Horvat Krajnc Zupančič Kovačič Potočnik Mlakar Kos Vidmar Golob Turk Kralj Zupan Bizjak Hribar Kavčič Mohorič Mezgec'],
  ['CZ', 'Chequia', 'CZE', 'Jan Petr Jakub Tomáš Martin Lukáš Ondřej Pavel Michal Zdeněk Tereza Kateřina Eliška Lucie', 'Novák Svoboda Novotný Dvořák Černý Procházka Kučera Veselý Horák Němec Marek Pokorný Pospíšil Hájek Král Jelínek Růžička Beneš Fiala Štybar'],
  ['AU', 'Australia', 'AUS', 'Jack Lachlan Cooper Mitchell Caleb Ben Nathan Luke Dylan Jai Chloe Grace Matilda Ruby Brodie', 'Smith Jones Williams Brown Wilson Taylor Johnson White Martin Anderson Thompson Nguyen Thomas Walker Harris Lee Ryan Robinson Kelly King Ewan Matthews'],
  ['CA', 'Canadá', 'CAN', 'Liam Noah Ethan Owen Mathieu Félix Hugo Derek Michael Guillaume Olivia Maude Léa Alison Emily', 'Tremblay Gagnon Roy Côté Bouchard Gauthier Morin Lavoie Fortin Gagné Ouellet Pelletier Bélanger Lévesque Smith Brown Wilson Martin Woods Houle'],
  ['JP', 'Japón', 'JPN', 'Yukiya Kazushige Fumiyuki Hiroki Takeshi Ryo Kenta Shota Daiki Sota Yui Hina Sakura Aoi', 'Sato Suzuki Takahashi Tanaka Watanabe Ito Yamamoto Nakamura Kobayashi Kato Yoshida Yamada Sasaki Yamaguchi Matsumoto Arashiro Beppu Nitta'],
  ['EC', 'Ecuador', 'ECU', 'Richard Jhonatan Alexander Jefferson Byron Santiago Diego Andrés Miryam Gabriela', 'Carapaz Narváez Cepeda Caicedo Guamá Montenegro Chalapud Vaca Andrade Paredes Zambrano Cevallos Pazmiño Salazar'],
  ['VE', 'Venezuela', 'VEN', 'Orluis Jhonny Miguel José Carlos Luis Andrés Yeison Daniela María', 'Aular Rodríguez González Pérez Hernández García Díaz Martínez Rojas Contreras Ramírez Morillo Ubeto'],
  ['CL', 'Chile', 'CHI', 'Benjamín Vicente Martín Matías Agustín José Ignacio Catalina Antonia Fernanda', 'González Muñoz Rojas Díaz Pérez Soto Contreras Silva Martínez Sepúlveda Morales Rodríguez Fuentes Cabrera Valenzuela'],
];
const COUNTRY = Object.fromEntries(C.map(([c, n, c3, f, l]) => [c, { code: c, name: n, c3, first: f.split(' '), last: splitLast(l) }]));
// apellidos de varias palabras (de Jong, van den Berg, De Smet…)
function splitLast(s) {
  const out = [], w = s.split(' ');
  for (let i = 0; i < w.length; i++) {
    let x = w[i];
    while (/^(de|van|der|den|De|Van|Le|La)$/.test(x) && i + 1 < w.length) x += ' ' + w[++i];
    out.push(x);
  }
  return out;
}
export const COUNTRIES = C.map(([c, n]) => ({ code: c, name: n })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
export const countryName = (c) => COUNTRY[c]?.name || c;
export const country3 = (c) => COUNTRY[c]?.c3 || c;

// número pseudoaleatorio con semilla
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const pick = (r, a) => a[Math.floor(r() * a.length)];

function makeNames(r, count, countries, used = new Set()) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    const c = COUNTRY[pick(r, countries)];
    const name = `${pick(r, c.first)} ${pick(r, c.last)}`;
    if (used.has(name)) continue;
    used.add(name);
    out.push({ name, country: c.code });
  }
  return out;
}

// ---------- Tiempos ----------
// Vatios que se aplican según la pendiente: en las bajadas se pedalea menos (o nada) y en las subidas un poco más,
// como hace todo el mundo. fc: estilo del ciclista en las subidas (escalador > 1, rodador < 1).
function powerAt(P, g, fc = 1) {
  if (g > 3) return P * fc * (1 + Math.min(g - 3, 7) * 0.012);
  if (g < -2) return P * Math.max(0.12, 1 + (g + 2) / 6);
  return P * (fc > 1 ? 1 - (fc - 1) * 0.35 : 1 + (1 - fc) * 0.35); // en llano el rodador compensa
}

// Recorre la ruta a P vatios (con la física de la app). Devuelve el tiempo total y, si se pide, el instante (s) en
// que pasa por cada punto de la ruta.
// PARRILLA DE SALIDA (norma del CEO): en la salida nadie, simulado u online, aparece por delante de la línea ni pegado a ella o a otro.
// Puesto i → [metros respecto a la línea (siempre negativos), lado]. Primero dos hileras por fuera (dejan libre el centro, donde vas tú
// con tu grupeta y la cámara) y después filas de cuatro al tresbolillo, cada una 2,8 m detrás de la anterior.
export function gridSlot(i, hasGroup = false) {
  const jit = (((i * 7919) % 13) / 13 - 0.5) * 0.5; // pequeño desorden fijo: no parecen soldados
  if (i < 8) return [-(2.8 + Math.floor(i / 2) * 2.8) + jit, (i % 2 ? 1 : -1) * (hasGroup ? 1.9 : 1.7)];
  const j = i - 8, row = Math.floor(j / 4), col = j % 4;
  return [-(14.4 + row * 2.8) + jit, (col - 1.5) * 1.1 + (row % 2 ? 0.25 : -0.25)];
}

export function simulate(route, P, { kg = 75, bikeKg = 9, fc = 1, record = false } = {}) {
  const ph = new BikePhysics({ riderKg: kg, bikeKg });
  ph.setWorld(route.world || null); // Marte o la Luna
  const n = route.n, step = route.step, total = route.total;
  const tAt = record ? new Float32Array(n) : null;
  let d = 0, t = 0, next = 1;
  const dt = 1, maxT = 72 * 3600;
  while (d < total && t < maxT) {
    const x = d / step, i = Math.min(n - 2, Math.floor(x)), f = x - i;
    const g = route.grade[i] + (route.grade[i + 1] - route.grade[i]) * f;
    const e = route.ele[i] + (route.ele[i + 1] - route.ele[i]) * f;
    let v = ph.step(dt, powerAt(P, g, fc), g, e);
    if (v < 1) { v = 1; ph.v = 1; } // nunca parado (en rampas imposibles, a pie de bici)
    const nd = d + v * dt;
    if (record) {
      while (next < n && next * step <= nd) { tAt[next] = t + ((next * step - d) / (nd - d)) * dt; next++; }
    }
    d = nd; t += dt;
  }
  if (record) while (next < n) tAt[next++] = t;
  return { time: t - (d - total) / Math.max(0.5, ph.v), tAt };
}

// Intensidad que se aguanta según la duración (fracción del FTP): ~1 en una hora, 0,87 en dos, 0,8 en tres…
const sustain = (h) => Math.max(0.55, Math.min(1.02, 0.98 * Math.pow(Math.max(0.25, h), -0.2)));

// Los tres ritmos recomendados para esta ruta: tranquilo, medio y rápido
export function paces(route, { ftp, kg, bikeKg }) {
  let T = (route.total / 7.5); // primera idea: 27 km/h
  let fast = 0;
  for (let k = 0; k < 4; k++) {
    fast = sustain(T / 3600);
    T = simulate(route, ftp * fast, { kg, bikeKg }).time;
  }
  const mk = (id, label, f) => {
    const w = Math.round(ftp * f);
    return { id, label, w, f, time: Math.round(simulate(route, w, { kg, bikeKg }).time) };
  };
  return [mk('slow', 'Tranquilo', fast * 0.72), mk('mid', 'Medio', fast * 0.85), mk('fast', 'Rápido', fast)];
}

// ---------- Equipos (equipaciones de las marcas de la tienda) ----------
const byBrandSlot = {};
// (sin bicis de contrarreloj: los rivales van con la postura de carretera)
for (const it of ITEMS) if (!it.colors?.tt) ((byBrandSlot[it.brand] ||= {})[it.slot] ||= []).push(it.id);
const anyOf = (r, brands, slot) => {
  const ids = brands.flatMap((b) => byBrandSlot[b]?.[slot] || []);
  return ids.length ? pick(r, ids) : undefined;
};
const TEAM_BRANDS = ['velanima', 'solano', 'gelida', 'nimbo', 'ferrovento', 'windkant', 'lucerna', 'passeri', 'montaraz', 'ruedaloca', 'tobilla', 'calzurro', 'cupula', 'aquilon', 'ventolera'];
const TEAM_SUFFIX = ['Pro Team', 'Racing', 'Cycling Team', 'Factory Team', 'Squadra', 'Development'];
function makeTeam(r, brand) {
  const own = (slot) => byBrandSlot[brand]?.[slot]?.length ? pick(r, byBrandSlot[brand][slot]) : undefined;
  const equip = {
    maillot: own('maillot'), culote: own('culote'), guantes: own('guantes'), calcetines: own('calcetines'), bidon: own('bidon'),
    casco: own('casco') || anyOf(r, ['nimbo', 'cupula', 'aquilon'], 'casco'),
    gafas: own('gafas') || anyOf(r, ['lucerna', 'tenax'], 'gafas'),
    zapatillas: own('zapatillas') || anyOf(r, ['passeri', 'tenax'], 'zapatillas'),
    bici_carretera: own('bici_carretera') || anyOf(r, ['ferrovento', 'windkant'], 'bici_carretera'),
    bici_montana: own('bici_montana') || anyOf(r, ['montaraz'], 'bici_montana'),
    ruedas: own('ruedas') || anyOf(r, ['ventolera', 'windkant', 'ferrovento'], 'ruedas'),
  };
  for (const k of Object.keys(equip)) if (!equip[k]) delete equip[k];
  return { brand, name: `${brandName(brand)} ${pick(r, TEAM_SUFFIX)}`, equip };
}

// ---------- La carrera ----------
// cfg: la elección del usuario. me: { ftp, kg, bikeKg, name, equip, mobile }
export class Race {
  constructor(route, cfg, me) {
    this.route = route; this.cfg = { ...cfg }; this.me = me;
    this.t = 0; this.done = false;
    const seed = (Math.round(route.total) * 31 + route.n * 7 + Math.floor(Date.now() / 1000)) >>> 0;
    const r = rng(seed);
    this.r = r;
    this.viewer = !!me.viewer; // visor: ciclistas rondando alrededor, sin carrera de verdad
    this.vclk = 0;
    const race = cfg.mode === 'race' || this.viewer;
    const goal = race ? Math.max(300, cfg.goal || 3600) : 0;
    this.goal = goal;
    const used = new Set();
    // Equipos: tantas equipaciones como caben en el aparato (cada una es un modelo 3D más)
    const nTeams = race ? Math.min(me.mobile ? 4 : 8, Math.max(2, Math.ceil(cfg.n / 6))) : 0;
    const brands = [...TEAM_BRANDS].sort(() => r() - 0.5).slice(0, nTeams);
    this.teams = brands.map((b) => makeTeam(r, b));
    // la grupeta va vestida como tú (con bici de contrarreloj, ellos llevan la de carretera de serie: su postura es otra)
    const mine = { ...me.equip };
    if (ITEM[mine.bici_carretera]?.colors?.tt) delete mine.bici_carretera;
    this.teams.push({ brand: 'me', name: 'Tu grupeta', equip: mine, mine: true });
    this.myTeam = this.teams.length - 1;
    // Grupeta: de tu país, con tu equipación
    const gN = Math.max(0, Math.min(5, cfg.group | 0));
    this.group = makeNames(r, gN, [cfg.country], used).map((x, k) => ({ ...x, team: this.myTeam, slot: k, along: 0, lat: 0, mate: true }));
    // Rivales
    this.riders = [];
    if (race) {
      const N = Math.max(1, Math.min(50, cfg.n | 0) - 1 - gN); // participantes: tú, tu grupeta y los rivales
      const others = COUNTRIES.map((c) => c.code).filter((c) => c !== cfg.country);
      if (this.viewer) {
        // Visor: cada uno va y viene alrededor de la cámara (a ratos más rápido, a ratos más lento): te pasan y los pasas
        for (let i = 0; i < N; i++) {
          const c = cfg.scope === 'country' || r() < 0.34 ? cfg.country : pick(r, others);
          const nm = makeNames(r, 1, [c], used)[0] || makeNames(r, 1, [cfg.country], used)[0];
          this.riders.push({
            ...nm, key: 'r' + i, team: Math.floor(r() * nTeams), base: -70 + (140 * (i + r() * 0.8)) / N, amp: 14 + r() * 34,
            grid: gridSlot(i, gN > 0), per: 35 + r() * 55, ph: r() * 6.28, lane: (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.9), cadBase: 84 + r() * 12, w: 0.6 + r() * 0.5,
          });
        }
        return;
      }
      const list = [];
      for (let i = 0; i < N; i++) list.push(cfg.scope === 'country' || r() < 0.34 ? cfg.country : pick(r, others));
      const names = list.map((c) => makeNames(r, 1, [c], used)[0] || makeNames(r, 1, [cfg.country], used)[0]);
      const times = targetTimes(r, goal, N, cfg.level);
      const kg = me.kg, bikeKg = me.bikeKg;
      // tiempo según los vatios, para cada estilo (escalador, regular, rodador); así se sabe qué vatios lleva cada uno
      const styles = [1.08, 1, 0.93];
      const grids = styles.map((fc) => {
        const g = [];
        for (let k = 0; k < 22; k++) { const P = me.ftp * 0.2 * Math.pow(1.11, k); g.push([P, simulate(route, P, { kg, bikeKg, fc }).time]); }
        return g;
      });
      times.forEach((T, i) => {
        const si = Math.floor(r() * 3), fc = styles[si], g = grids[si];
        let P = g[g.length - 1][0];
        for (let k = 0; k < g.length - 1; k++) {
          const [p0, t0] = g[k], [p1, t1] = g[k + 1];
          if (T <= t0 && T >= t1) { const f = Math.log(t0 / T) / Math.log(t0 / t1); P = p0 * Math.pow(p1 / p0, f); break; }
          if (k === 0 && T > t0) { P = p0; break; }
        }
        const sim = simulate(route, P, { kg, bikeKg, fc, record: true });
        const k = T / sim.time; // se ajusta para que llegue justo en su tiempo
        for (let j = 0; j < sim.tAt.length; j++) sim.tAt[j] *= k;
        this.riders.push({
          ...names[i], key: 'r' + i, team: Math.floor(r() * nTeams), P: P / k, fc, style: si, finish: T, tAt: sim.tAt,
          lane: (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.9), ph: r() * 6.28, cadBase: 84 + r() * 12,
        });
      });
      // parrilla: los más rápidos delante, así nadie tiene que atravesar el grupo nada más salir
      [...this.riders].sort((a, b) => a.finish - b.finish).forEach((rd, k) => { rd.grid = gridSlot(k, gN > 0); });
    }
  }

  get active() { return this.riders.length > 0 || this.group.length > 0; }

  tick(dt) { this.t += dt; }
  // Visor: el reloj de los que ruedan alrededor solo corre mientras avanzas (parado, se quedan quietos contigo)
  tickViewer(dt, userV) { this.vclk += dt * Math.min(1, Math.max(0, userV) / 4); this.vrate = Math.min(1, Math.max(0, userV) / 4); }
  // Visor: metros respecto a ti. En la salida, su puesto de parrilla (detrás de la línea); luego, rodando a tu alrededor
  _vpos(rd, userD) {
    const x = Math.max(0, Math.min(1, (userD - 10) / 400)), f = x * x * (3 - 2 * x);
    return rd.grid[0] * (1 - f) + this._voff(rd) * f;
  }
  _voff(rd) { return rd.base + rd.amp * Math.sin(this.vclk / rd.per + rd.ph); }

  // Distancia de un rival en el instante t (s)
  distOf(rd, t = this.t) {
    const a = rd.tAt, n = a.length, step = this.route.step;
    if (t >= a[n - 1]) return this.route.total;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m; else hi = m; }
    const f = (t - a[lo]) / Math.max(1e-6, a[hi] - a[lo]);
    return (lo + f) * step;
  }
  // Instante en que un rival pasa (o pasará) por la distancia d
  timeAt(rd, d) {
    const x = Math.max(0, Math.min(this.route.total, d)) / this.route.step, i = Math.min(rd.tAt.length - 2, Math.floor(x));
    return rd.tAt[i] + (rd.tAt[i + 1] - rd.tAt[i]) * (x - i);
  }

  // Posiciones de todos (para el 3D y la tabla). userD: distancia del usuario. userV: su velocidad.
  // Grupeta: a su alrededor (dos delante, dos a los lados y uno abriendo camino); en los últimos 250 m se quedan todos detrás.
  others(userD, userV, cad) {
    const out = [];
    const total = this.route.total;
    const left = total - userD;
    // 0 → posición normal, 1 → todos detrás: en la meta y también en la salida (nadie por delante de la línea)
    const back = Math.max(0, Math.min(1, (260 - left) / 120), Math.min(1, (60 - userD) / 50));
    const SLOTS = [[2.2, -0.85], [2.2, 0.85], [-0.5, -1.35], [-0.5, 1.35], [4.4, 0]]; // delante y a los lados (sin tapar la cámara)
    const BACK = [[-2.2, -0.9], [-2.2, 0.9], [-4.4, -0.6], [-4.4, 0.7], [-6.6, 0]];
    for (const m of this.group) {
      const [a0, l0] = SLOTS[m.slot], [a1, l1] = BACK[m.slot];
      const along = a0 + (a1 - a0) * back, lat = l0 + (l1 - l0) * back;
      if (!m.placed) { m.placed = true; m.along = along; m.lat = lat; } // de entrada ya en su sitio, sin venir desde la línea
      m.along += (along - m.along) * 0.08; m.lat += (lat - m.lat) * 0.08;
      if (this.done) { m.d = Math.min(total, m.d ?? userD); continue; }
      m.d = Math.min(total, userD + m.along);
      out.push({ key: 'g' + m.slot, team: m.team, name: m.name, country: m.country, c3: country3(m.country), d: m.d, lat: m.lat, v: userV, cad, mate: true });
    }
    const t = this.t;
    if (this.viewer) {
      for (const rd of this.riders) {
        // en la salida, en parrilla detrás de la línea; se van soltando a rodar a tu alrededor en los primeros 400 m
        const x = Math.max(0, Math.min(1, (userD - 10) / 400)), f = x * x * (3 - 2 * x);
        const off = this._vpos(rd, userD);
        const d = Math.min(total, userD + off);
        const dv = (rd.amp / rd.per) * Math.cos(this.vclk / rd.per + rd.ph) * (this.vrate || 0) * f
          + (this._voff(rd) - rd.grid[0]) * (6 * x * (1 - x) / 400) * userV * (userD > 10 && x < 1 ? 1 : 0);
        const v = Math.max(0, userV + dv);
        const lat = rd.grid[1] * (1 - f) + (rd.lane + 0.35 * Math.sin(this.vclk / 23 + rd.ph)) * f;
        out.push({ key: rd.key, team: rd.team, name: rd.name, country: rd.country, c3: country3(rd.country), d, lat, v, cad: v > 0.5 ? rd.cadBase : 0 });
      }
    }
    for (const rd of this.viewer ? [] : this.riders) {
      let d = this.distOf(rd, t);
      // en la salida, en filas detrás de la línea, hasta que el pelotón se estira
      const k = d < 300 ? 1 - d / 300 : 0;
      d += rd.grid[0] * k;
      const d2 = this.distOf(rd, t + 1);
      const v = Math.max(0, d2 - this.distOf(rd, t));
      const x = d / this.route.step, i = Math.max(0, Math.min(this.route.n - 1, Math.round(x)));
      const g = this.route.grade[i] || 0;
      const fin = d >= total;
      const lat = rd.grid[1] * k + (rd.lane + 0.35 * Math.sin(t / 23 + rd.ph)) * (1 - k);
      out.push({
        key: rd.key, team: rd.team, name: rd.name, country: rd.country, c3: country3(rd.country), d, lat, v: fin ? 0 : v,
        cad: fin || g < -4 ? 0 : rd.cadBase - Math.max(0, g) * 1.4, fin,
      });
    }
    // dos rivales que van a la par no se pisan
    const near = out.filter((o) => !o.mate && Math.abs(o.d - userD) < 300).sort((a, b) => a.d - b.d);
    for (let i = 1; i < near.length; i++) {
      for (let j = i - 1; j >= 0 && near[i].d - near[j].d < 2.2; j--) {
        if (Math.abs(near[i].lat - near[j].lat) < 0.75) near[i].lat = Math.max(-1.9, Math.min(1.9, near[j].lat + (near[i].lat >= near[j].lat ? 0.8 : -0.8)));
      }
    }
    // y ninguno se mete encima del usuario o de su grupeta, ni justo detrás tapando la cámara: abre hueco por un lado
    const wide = 1.3 + (this.group.length ? 0.55 : 0);
    for (const o of near) {
      const rel = o.d - userD;
      if (rel < 7 && rel > -12 && Math.abs(o.lat) < wide) o.lat = Math.sign(o.lat || 1) * (wide + 0.05);
    }
    return out;
  }

  // Tabla «Ciclistas»: los que van justo delante y detrás. n: filas por cada lado.
  // extra: ciclistas online (personas de verdad) que van por la ruta: salen en la tabla, pero no cuentan para el puesto de la carrera
  board(userD, userV, wkg, n = 3, meName = 'Tú', extra = []) {
    const total = this.route.total, t = this.t, kg = this.me.kg;
    const v = Math.max(2, userV || 5);
    const all = [{ name: meName, country: this.cfg.country, d: userD, me: true, gap: 0, wkg }];
    for (const m of this.group) all.push({ name: m.name, country: m.country, d: m.d ?? userD, mate: true, gap: ((m.d ?? userD) - userD) / v, wkg: wkg * (0.95 + 0.05 * Math.sin(t / 7 + m.slot)) });
    for (const rd of this.viewer ? this.riders : []) {
      const off = this._vpos(rd, userD), d = Math.min(total, userD + off);
      all.push({ name: rd.name, country: rd.country, d, gap: off / v, wkg: (this.me.ftp / kg) * rd.w * (0.9 + 0.1 * Math.sin(this.vclk / 9 + rd.ph)) });
    }
    for (const rd of this.viewer ? [] : this.riders) {
      const d = this.distOf(rd, t);
      const gap = d > userD ? t - this.timeAt(rd, userD) : -(this.timeAt(rd, userD) - t);
      const x = Math.min(this.route.n - 1, Math.round(d / this.route.step));
      const g = this.route.grade[x] || 0;
      all.push({ name: rd.name, country: rd.country, d, gap, fin: d >= total, finish: rd.finish, wkg: d >= total ? 0 : powerAt(rd.P, g, rd.fc) / kg });
    }
    // ya en meta: por tiempo; los demás, por distancia
    all.sort((a, b) => (b.d - a.d) || (a.me ? -1 : b.me ? 1 : 0) || ((a.finish ?? Infinity) - (b.finish ?? Infinity)));
    const ranked = all.slice();
    if (extra.length) {
      for (const x of extra) all.push(x);
      all.sort((a, b) => (b.d - a.d) || (a.me ? -1 : b.me ? 1 : 0) || ((a.finish ?? Infinity) - (b.finish ?? Infinity)));
    }
    const pos = all.findIndex((r) => r.me), rpos = ranked.findIndex((r) => r.me);
    const rows = all.slice(Math.max(0, pos - n), pos + n + 1).map((r) => ({
      name: r.name, flag: country3(r.country), cc: r.country, me: !!r.me, mate: !!r.mate, km: Math.max(0, r.d) / 1000,
      gap: r.me ? 0 : r.gap, wkg: r.wkg, place: r.online ? '·' : ranked.indexOf(r) + 1, online: !!r.online, uv: r.uv, sim: r.sim,
    }));
    const ahead = rpos > 0 ? ranked[rpos - 1] : null;
    return { rows, pos: rpos + 1, total: ranked.length, ahead: ahead && { name: ahead.name, gap: ahead.gap, flag: country3(ahead.country) } };
  }

  // Clasificación final. userTime: tiempo del usuario (s); completed: si llegó a meta.
  result(userTime, completed, userD, meName = 'Tú') {
    this.done = true;
    const rows = this.riders.map((rd) => ({ name: rd.name, country: rd.country, time: rd.finish }));
    if (completed) {
      rows.push({ name: meName, country: this.cfg.country, time: userTime, me: true });
      this.group.forEach((m, k) => rows.push({ name: m.name, country: m.country, time: userTime + 0.4 + k * 0.3, mate: true }));
    }
    rows.sort((a, b) => a.time - b.time);
    rows.forEach((r, i) => { r.place = i + 1; });
    const me = rows.find((r) => r.me);
    let ret = null;
    if (!completed) {
      const live = this.board(userD, 5, 0, 0, meName);
      ret = { km: userD / 1000, pos: live.pos, total: live.total };
    }
    return { rows, me, ret, total: rows.length + (completed ? 0 : 1 + this.group.length), goal: this.goal, level: this.cfg.level, race: this.cfg.mode === 'race' };
  }
}

// Tiempos finales de los rivales según el nivel (goal: tiempo objetivo del usuario, s)
function targetTimes(r, goal, N, level) {
  const out = [];
  const spread = (a, b, k0 = 0) => {
    for (let i = k0; i < N; i++) {
      const q = N - k0 > 1 ? (i - k0) / (N - k0 - 1) : 0;
      out.push(goal * (a + (b - a) * Math.pow(q, 1.25) + (q > 0 ? (r() - 0.5) * 0.012 : 0)));
    }
  };
  if (level === 'easy') spread(1.06, 1.5);
  else if (level === 'hard') spread(1.004, 1.12);
  else if (level === 'auto') spread(0.975, 1.2); // sin objetivo: entre Normal y Difícil, alrededor de tu tiempo real
  else if (level === 'extreme') {
    const k = 1 + Math.floor(r() * 3); // de 1 a 3 por debajo de tu objetivo
    for (let i = 0; i < Math.min(k, N); i++) out.push(goal * (0.965 + r() * 0.03));
    if (N > k) spread(1.002, 1.08, k);
  } else spread(1.018, 1.28);
  // nunca por debajo del objetivo salvo en Extremo
  return out.map((t) => (level === 'extreme' || level === 'auto' ? t : Math.max(goal * 1.003, t))).sort((a, b) => a - b);
}

export function fmtHMS(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}
export function fmtHM(s) {
  s = Math.max(0, Math.round(s / 60) * 60);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}
// «2:45», «2h45», «165» (minutos), «2:45:30» → segundos
export function parseGoal(txt) {
  const t = String(txt || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return 0;
  let m = /^(\d+)[:h.](\d{1,2})(?::(\d{1,2}))?$/.exec(t);
  if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
  m = /^(\d+)(?:min|m)?$/.exec(t);
  if (m) return (+m[1]) * 60;
  return 0;
}
