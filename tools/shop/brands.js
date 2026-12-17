// Marcas ficticias para la tienda de TENAX Indoor.
// Cada símbolo se dibuja en una caja de 100x100.
module.exports = [
{
  id:'tenax', name:'TENAX Team', cat:'Equipación de la casa', font:'SairaCondensed', word:'TENAX', sub:'TEAM', ls:4,
  c:{a:'#4B5320', b:'#ff6a13', c:'#ffffff', ink:'#1b1e12'},
  sym:c=>`<path d="M50 4 90 22v34c0 22-17 35-40 42C27 91 10 78 10 56V22Z" fill="${c.a}"/>
  <path d="M28 30h44v11H56v38H44V41H28Z" fill="${c.c}"/><path d="M14 62 86 50v9L18 72Z" fill="${c.b}"/>`
},
{
  id:'velanima', name:'Velánima', cat:'Ropa de competición', font:'PlayfairDisplay', word:'Velánima', ls:0,
  c:{a:'#6d1a2a', b:'#b8924a', c:'#efe6d2', ink:'#2a0d13'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/><circle cx="50" cy="50" r="40" fill="none" stroke="${c.b}" stroke-width="2"/>
  <path d="M18 74C42 68 62 50 80 18 74 52 54 70 26 80Z" fill="${c.c}"/>
  <path d="M24 62C44 58 58 44 70 26 66 46 52 60 30 68Z" fill="${c.b}"/>
  <path d="M30 50C44 48 52 40 60 30 58 42 50 50 36 56Z" fill="${c.c}"/>`
},
{
  id:'solano', name:'Solano', cat:'Ropa de club y urbana', font:'JosefinSans', word:'solano', sub:'cycling club', ls:6,
  c:{a:'#c4572e', b:'#e9d8b8', c:'#2a1f1a', ink:'#2a1f1a'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.b}"/><path d="M24 60a26 26 0 0 1 52 0Z" fill="${c.a}"/>
  <g stroke="${c.a}" stroke-width="5" stroke-linecap="round"><path d="M50 18v8M28 27l5 6M72 27l-5 6M16 44l8 3M84 44l-8 3"/></g>
  <path d="M14 66h72M24 75h52" stroke="${c.c}" stroke-width="4" stroke-linecap="round"/>`
},
{
  id:'gelida', name:'Gélida', cat:'Ropa técnica de invierno', font:'Exo2', word:'GÉLIDA', ls:3,
  c:{a:'#1f2a33', b:'#8fd3f4', c:'#ffffff', ink:'#1f2a33'},
  sym:c=>`<path d="M50 4 90 27v46L50 96 10 73V27Z" fill="${c.a}"/>
  <g stroke="${c.b}" stroke-width="6" stroke-linecap="round" fill="none"><path d="M50 22v56M26 36l48 28M26 64l48-28"/>
  <path d="M42 26l8 8 8-8M42 74l8-8 8 8" stroke="${c.c}" stroke-width="4"/></g>`
},
{
  id:'nimbo', name:'Nimbo', cat:'Cascos', font:'Comfortaa', word:'nimbo', ls:1,
  c:{a:'#2b2f36', b:'#c6f432', c:'#ffffff', ink:'#2b2f36'},
  sym:c=>`<path d="M10 66C10 36 30 18 56 18c20 0 34 14 34 34v14Z" fill="${c.a}"/>
  <g fill="${c.c}"><path d="M30 46c4-10 10-16 18-18l2 6c-6 2-11 7-14 14Z"/><path d="M48 44c2-6 6-10 12-12l3 6c-4 1-7 4-9 8Z"/><path d="M66 42c1-3 3-5 6-6l4 5c-2 1-3 2-4 4Z"/></g>
  <rect x="10" y="72" width="80" height="8" rx="4" fill="${c.b}"/>`
},
{
  id:'lucerna', name:'Lucerna', cat:'Gafas', font:'Montserrat', word:'LUCERNA', ls:9,
  c:{a:'#2d1e6b', b:'#ff5a5f', c:'#ffd23f', d:'#38d6c4', ink:'#2d1e6b'},
  sym:c=>`<path d="M6 40C6 26 20 22 50 22s44 4 44 18c0 18-10 32-24 32-10 0-14-10-20-10S40 72 30 72C16 72 6 58 6 40Z" fill="${c.a}"/>
  <path d="M14 60 40 28h10L22 66Z" fill="${c.b}"/><path d="M26 66 54 30h8L34 70Z" fill="${c.c}"/><path d="M38 64 62 32h6L44 66Z" fill="${c.d}"/>
  <path d="M6 40C6 26 20 22 50 22s44 4 44 18" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>`
},
{
  id:'passeri', name:'Passeri', cat:'Zapatillas', font:'CormorantGaramond', word:'Passeri', sub:'calzature', ls:2,
  c:{a:'#16161a', b:'#c9a24a', c:'#ffffff', ink:'#16161a'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/>
  <path d="M16 62c6-12 18-20 32-22 4-10 12-16 22-16 6 0 10 4 12 8l8 2-8 4c0 16-14 30-34 32l-10 10 2-12-16 4 10-8Z" fill="${c.b}"/>
  <circle cx="68" cy="32" r="3" fill="${c.a}"/><path d="M34 54c10 4 22 2 30-8" stroke="${c.a}" stroke-width="3" fill="none" stroke-linecap="round"/>`
},
{
  id:'ferrovento', name:'Ferrovento', cat:'Bicis de carretera clásicas', font:'Cinzel', word:'FERROVENTO', ls:3,
  c:{a:'#12355b', b:'#d4a64a', c:'#b3262e', ink:'#12355b'},
  sym:c=>`<path d="M14 8h72v40c0 24-16 38-36 46C30 86 14 72 14 48Z" fill="${c.a}" stroke="${c.b}" stroke-width="4"/>
  <path d="M36 22h32v9H47v10h17v9H47v22H36Z" fill="${c.b}"/>
  <g stroke="${c.c}" stroke-width="4" stroke-linecap="round"><path d="M54 58h18M58 66h12M62 74h6"/></g>`
},
{
  id:'windkant', name:'Windkant', cat:'Bicis aero', font:'ChakraPetch', word:'WINDKANT', ls:4,
  c:{a:'#111418', b:'#00d2c4', c:'#ffffff', ink:'#111418'},
  sym:c=>`<rect x="4" y="4" width="92" height="92" rx="14" fill="${c.a}"/>
  <path d="M14 30h14l8 30 8-22h12l8 22 8-30h14L72 74H60l-10-24-10 24H28Z" fill="${c.c}"/>
  <path d="M40 74h20l-4 10H36Z" fill="${c.b}"/>`
},
{
  id:'montaraz', name:'Montaraz', cat:'MTB y gravel', font:'Anton', word:'MONTARAZ', ls:3,
  c:{a:'#23442e', b:'#e0a526', c:'#f4efe2', ink:'#23442e'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/><circle cx="68" cy="32" r="8" fill="${c.b}"/>
  <path d="M10 74 34 36l12 18 12-14 32 34Z" fill="${c.c}"/><path d="M34 36l7 11-7-3-6 6Z" fill="${c.a}" opacity=".35"/>
  <path d="M10 74h80v6H10Z" fill="${c.b}"/>`
},
{
  id:'ruedaloca', name:'Ruedaloca', cat:'Calcetines, guantes y gorras', font:'Fredoka', word:'ruedaloca', ls:0,
  c:{a:'#ff4f8b', b:'#ffd23f', c:'#2a2140', ink:'#2a2140'},
  sym:c=>`<circle cx="50" cy="50" r="44" fill="${c.b}" stroke="${c.c}" stroke-width="6"/><circle cx="50" cy="50" r="30" fill="none" stroke="${c.a}" stroke-width="4" stroke-dasharray="6 6"/>
  <circle cx="38" cy="42" r="6" fill="${c.c}"/><circle cx="62" cy="42" r="6" fill="${c.c}"/>
  <path d="M34 58c8 12 24 12 32 0" stroke="${c.c}" stroke-width="6" fill="none" stroke-linecap="round"/>`
},
{
  id:'tobilla', name:'Tobilla', cat:'Calcetines divertidos', font:'Pacifico', word:'Tobilla', ls:0,
  c:{a:'#00a6a6', b:'#ffb000', c:'#ffffff', ink:'#0b4f4f'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/>
  <path d="M38 16h22v38c0 4 2 6 6 8l12 6c6 3 6 12-1 14-4 1-8 0-12-1L40 76c-6-2-8-6-8-12V16Z" fill="${c.c}"/>
  <path d="M38 22h22v8H38zM38 36h22v6H38z" fill="${c.b}"/><circle cx="72" cy="76" r="4" fill="${c.b}"/>`
},
{
  id:'calzurro', name:'Calzurro', cat:'Calcetines retro', font:'Bungee', word:'CALZURRO', ls:1,
  c:{a:'#d7263d', b:'#1b998b', c:'#f6f1e1', ink:'#2b1b17'},
  sym:c=>`<rect x="6" y="6" width="88" height="88" rx="22" fill="${c.c}"/>
  <rect x="6" y="6" width="88" height="88" rx="22" fill="none" stroke="${c.a}" stroke-width="6"/>
  <path d="M20 30h60M20 44h60" stroke="${c.a}" stroke-width="8"/><path d="M20 58h60" stroke="${c.b}" stroke-width="8"/>
  <path d="M20 72h60" stroke="${c.a}" stroke-width="8"/>`
},
{
  id:'cupula', name:'Cúpula', cat:'Cascos de ciudad y carretera', font:'Righteous', word:'CÚPULA', ls:3,
  c:{a:'#3d5a80', b:'#ee6c4d', c:'#e0fbfc', ink:'#293241'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/>
  <path d="M16 66a34 34 0 0 1 68 0Z" fill="${c.c}"/><path d="M28 66a22 22 0 0 1 44 0" fill="none" stroke="${c.b}" stroke-width="7"/>
  <path d="M12 72h76" stroke="${c.b}" stroke-width="6" stroke-linecap="round"/>`
},
{
  id:'aquilon', name:'Aquilón', cat:'Cascos aerodinámicos', font:'Orbitron', word:'AQUILÓN', ls:4,
  c:{a:'#0b0c10', b:'#e5e5e5', c:'#ff3c38', ink:'#0b0c10'},
  sym:c=>`<path d="M50 4 94 50 50 96 6 50Z" fill="${c.a}"/>
  <path d="M22 60c0-16 12-26 30-26 14 0 24 6 30 18-14-2-26 2-36 10Z" fill="${c.b}"/>
  <path d="M18 70h30M26 78h24" stroke="${c.c}" stroke-width="5" stroke-linecap="round"/>`
},
{
  id:'ventolera', name:'Ventolera', cat:'Ruedas de carbono', font:'RussoOne', word:'VENTOLERA', ls:2,
  c:{a:'#14213d', b:'#fca311', c:'#e5e5e5', ink:'#14213d'},
  sym:c=>`<circle cx="50" cy="50" r="46" fill="${c.a}"/><circle cx="50" cy="50" r="33" fill="none" stroke="${c.c}" stroke-width="10"/>
  <circle cx="50" cy="50" r="33" fill="none" stroke="${c.b}" stroke-width="10" stroke-dasharray="40 64" />
  <circle cx="50" cy="50" r="7" fill="${c.b}"/><path d="M50 50 28 24M50 50l30 6M50 50l-6 30" stroke="${c.c}" stroke-width="2"/>`
},
];
