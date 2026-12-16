// Elementos con nombre (ermitas, estatuas, monumentos…) cuya forma no dice el mapa.
//
// NORMA (vale para todos los recorridos, también los importados):
//  1. Si el mapa dice la forma (estatua, busto, fuente, obelisco…), se dibuja esa forma.
//  2. Si no la dice pero el elemento tiene nombre, se busca qué es:
//     a) en el CATÁLOGO de abajo, hecho mirando fotos reales del sitio (una por elemento, con su fuente);
//     b) en su ficha de Wikidata, si el mapa la enlaza (qué tipo de cosa es: ermita, cruz, torre…);
//     c) por las palabras del nombre («Ermita…», «Cruz…», «Dama…», «Molino…»).
//     Con eso se modela algo parecido y queda anotado en la revisión como «modelado según fotos / nombre».
//  3. Solo si nada de eso dice qué es, no se dibuja y queda como duda.
// Las fotos se miran a mano y se resumen aquí en medidas y colores: nunca se copian imágenes de Google Maps
// ni de sus vistas 3D (sus condiciones lo prohíben), solo fotos publicadas del elemento.

export const CATALOG = [
  {
    match: /ermita de la virgen de la escarihuela/i, kind: 'chapel',
    // Fotos: Diputación de Málaga (malaga.es, patrimonio) y conocetusfuentes.com (M. Limón, 2016)
    opts: { w: 6, l: 9, h: 4.2, wall: '#f4f2ec', trim: '#c98a4e', roof: '#b4553a', door: '#5a3a26', plinth: '#a9a39a', bellGable: true, side: 'shrine' },
  },
  {
    match: /^dama goyesca$/i, kind: 'lady',
    // Fotos: minube.com (Lala). Bronce a tamaño natural de Francisco Parra (2009): traje goyesco de falda larga,
    // mangas abullonadas, pelo rizado recogido, abanico cerrado en la mano. Pedestal de piedra.
    opts: { bronze: '#5b4a36' },
  },
  {
    match: /agradecimiento a los m[eé]dicos|monumento a los sanitarios/i, kind: 'heart',
    // Foto: Diario Sur (21-6-2021). Gran corazón blanco abierto con una cruz azul de farmacia y un
    // electrocardiograma dentro, en el centro de una rotonda, con un cartel blanco delante.
    opts: { color: '#f5f5f5', cross: '#2f8fd8' },
  },
  {
    match: /remodelaci[oó]n de la plaza/i, kind: 'monolith',
    // Placa conmemorativa de la reforma de la plaza: piedra baja con su placa
    opts: { h: 1.1 },
  },
];

// Tipos de Wikidata (P31 «es un/una») → forma que sabemos dibujar
const WIKIDATA_KIND = {
  Q108325: 'chapel', Q1457501: 'chapel', Q16970: 'chapel', Q2977: 'chapel', Q44613: 'chapel', Q160742: 'chapel', // capilla, ermita, iglesia, catedral, monasterio, abadía
  Q17505024: 'chapel', Q1088552: 'chapel', Q56242215: 'chapel',
  Q179700: 'statue', Q860861: 'sculpture', Q241045: 'bust', Q4989906: 'monument', Q5003624: 'monument',
  Q170980: 'monument', Q483453: 'fountain', Q40540: 'cross', Q2309609: 'cross', Q2972371: 'cross',
  Q12518: 'tower', Q1440300: 'tower', Q38720: 'windmill', Q721747: 'monolith', Q11666766: 'monolith',
};

// Palabras del nombre → forma
const BY_NAME = [
  [/\b(ermita|capilla|santuario|iglesia|parroquia|bas[ií]lica|chapelle|[ée]glise|chapel|church|kapelle|kirche)\b/i, 'chapel'],
  [/\b(cruz|crucero|calvario|croix|cross|kreuz)\b/i, 'cross'],
  [/\b(dama|virgen|se[ñn]ora|mujer|madre|santa|reina|bailaora|lavandera)\b/i, 'lady'],
  [/\b(busto|bust)\b/i, 'bust'],
  [/\b(estatua|statue|monumento a(l)? (?!los)|homenaje a(l)? (?!los))/i, 'statue'],
  [/\b(toro|caballo|le[oó]n|[áa]guila|bull|horse|lion|eagle|cabra|oso)\b/i, 'animal'],
  [/\b(fuente|font|fontaine|fountain|pil[oó]n|abrevadero|lavadero)\b/i, 'fountain'],
  [/\b(obelisco|obelisk|ob[ée]lisque|columna|column)\b/i, 'monument'],
  [/\b(torre|tower|tour|atalaya)\b/i, 'tower'],
  [/\b(molino|windmill|moulin)\b/i, 'windmill'],
  [/\b(placa|plaque|l[aá]pida|monolito|hito|memoria|recuerdo|remodelaci[oó]n|inauguraci[oó]n)\b/i, 'monolith'],
];

export function fromCatalog(name) {
  if (!name) return null;
  const c = CATALOG.find((e) => e.match.test(name));
  return c ? { kind: c.kind, opts: c.opts, how: 'fotos' } : null;
}

export function fromName(name) {
  if (!name) return null;
  for (const [re, kind] of BY_NAME) if (re.test(name)) return { kind, opts: {}, how: 'nombre' };
  return null;
}

// Consulta la ficha de Wikidata (gratuita, sin clave). Se guarda en este navegador.
export async function fromWikidata(qid) {
  if (!/^Q\d+$/.test(qid || '')) return null;
  const key = 'rodillo3d.wd.' + qid;
  let types = null;
  try { types = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  if (!types) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 6000);
      const j = await (await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { signal: ctl.signal })).json();
      clearTimeout(t);
      types = (j.entities?.[qid]?.claims?.P31 || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      try { localStorage.setItem(key, JSON.stringify(types)); } catch {}
    } catch { return null; }
  }
  for (const q of types) if (WIKIDATA_KIND[q]) return { kind: WIKIDATA_KIND[q], opts: {}, how: 'Wikidata' };
  return null;
}
