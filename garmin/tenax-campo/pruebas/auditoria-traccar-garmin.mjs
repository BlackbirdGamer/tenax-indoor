import { LiveLobby } from '../../../worker/tenax-worker.js';
let T = 1_800_000_000_000; const realNow = Date.now; Date.now = () => T;
const st=new Map();
const storage={get:async k=>st.get(k),put:async(k,v)=>{st.set(k,structuredClone(v))},delete:async k=>{[].concat(k).forEach(x=>st.delete(x))},list:async({prefix})=>new Map([...st].filter(([k])=>k.startsWith(prefix))),getAlarm:async()=>1,setAlarm:async()=>{}};
const socks=[]; const ctx={storage,blockConcurrencyWhile:f=>f(),getWebSockets:t=>socks.filter(s=>s.tags.includes(t))};
let L=new LiveLobby(ctx,{}); await new Promise(r=>setTimeout(r,5));
const K='k'.repeat(20), ID='rider0001';
const pts=[];for(let d=0;d<=60000;d+=50){pts.push([40+d/111000,-6,500,d]);}
await L.deviceRegister(new Request('http://x/live/device',{method:'POST',body:JSON.stringify({id:ID,key:K,name:'Sergio',race:{event:'Marcha',name:'Sergio',track:'T',total:60000,pts,start:0}})}));
const lat=(d)=>40+d/111000;
const traccar=async(d,tsAgo=0)=>(await L.devicePush(new Request('http://x',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Traccar Client'},body:`lat=${lat(d)}&lon=-6&timestamp=${Math.floor((T-tsAgo)/1000)}`}),new URL(`http://x/live/push/${ID}/${K}`))).json();
const watch=async(d,o={})=>(await L.devicePush(new Request('http://x',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({src:'garmin',lat:lat(d)+0.00015,lon:-6,t:Math.floor((T-20000)/1000),hr:150,p:o.p??230,cad:88,el:o.el})}),new URL(`http://x/live/push/${ID}/${K}?speedunit=ms&w=1&every=300`))).json();
const viewer={tags:['viewer','w:'+ID],att:{role:'viewer',watch:ID},serializeAttachment(a){this.att=a},deserializeAttachment(){return this.att},send(){}}; socks.push(viewer);
const cheer=async(k,name)=>{viewer.att.cheerAt=0; await L.webSocketMessage(viewer,JSON.stringify({t:'cheer',k,name}));};
const R=[]; const ok=(c,m)=>{R.push((c?'✓ ':'✗ ')+m);};
// A. Traccar cada 5 s (10 m/s) + reloj cada 5 min con su GPS 17 m desviado y posición de hace 20 s
let d=0; for(let i=0;i<60;i++){ T+=5000; d+=50; await traccar(d); if(i===30){ await watch(d-200,{el:1000}); } }
const s=L.devs.get(ID);
ok(Math.abs(s.d-d)<60, `A. distancia sin inflar con dos GPS: ${Math.round(s.d)} m (real ${d})`);
ok(L.last.get(ID).hr===150, `A. pulso del reloj se mantiene con Traccar: ${L.last.get(ID).hr}`);
ok(L.last.get(ID).el>=1000, `A. tiempo del reloj sin saltos: ${L.last.get(ID).el} s`);
// B. Traccar con posiciones guardadas sin cobertura que llegan tarde
const before=s.d; T+=5000; await traccar(d-300,120000); ok(L.devs.get(ID).d===before, 'B. posición vieja de Traccar (sin cobertura) ignorada, sin saltar atrás');
// C. 10 ánimos entre dos envíos del reloj, y uno repetido en menos de 10 s
for(let i=0;i<10;i++) await cheer(i%10,'Fan'+i);
viewer.att.cheerAt=T; await L.webSocketMessage(viewer,JSON.stringify({t:'cheer',k:1,name:'Spam'}));
let r=await watch(d); ok(r.ch.n===10 && r.ch.q.length===8, `C. reloj recibe n=${r.ch.n} y los 8 últimos (los 2 primeros se cuentan); repetido <10 s ignorado`);
// D. La sala se duerme (memoria perdida) y llega otro ánimo
await storage.put('ds:'+ID, L.devs.get(ID)); L=new LiveLobby(ctx,{}); await new Promise(r=>setTimeout(r,5));
await cheer(2,'Ana'); T+=5000; await traccar(d+=50); r=await watch(d); ok(r.ch.n===11, `D. tras dormirse la sala el contador sigue: n=${r.ch.n}`);
// E. iPhone cierra Traccar: el reloj (cada 5 min) toma la posición tras 60 s; pausa y fin
T+=70000; d+=700; r=await watch(d); ok(Math.abs(L.devs.get(ID).lat-(lat(d)+0.00015))>1e-6, 'E. con Traccar callado solo 70 s, la posición del Garmin NO se usa');
T+=240000; d+=700; r=await watch(d); ok(Math.abs(L.devs.get(ID).lat-(lat(d)+0.00015))<1e-6, 'E. con Traccar callado 5 min, la posición pasa al Garmin');
T+=460000; await L.alarm(); ok(L.last.get(ID)?.pause===true, 'E. a los ~7,5 min sin nada sale «en pausa»');
T+=200000; await L.alarm(); ok(L.devs.has(ID), 'E. a los 11 min sigue vivo (el reloj manda cada 5 min)');
T+=400000; await L.alarm(); ok(!L.devs.has(ID), 'E. a los ~18 min sin nada, la salida termina');
// F. Salida nueva: el contador de ánimos empieza de cero
T+=60000; await traccar(0); await cheer(0,'Nuevo'); r=await watch(10); ok(r.ch.n===1, `F. salida nueva: contador reiniciado n=${r.ch.n} (el reloj lo detecta)`);
// G. Reloj sin móvil (no manda): tras 6 min el pulso deja de mostrarse en vez de quedarse congelado
for(let i=0;i<80;i++){ T+=5000; await traccar(50*i+100); } ok(L.last.get(ID).hr===0, `G. reloj desconectado 6+ min: pulso ya no se muestra congelado (${L.last.get(ID).hr})`);
// H. Potencia 0 al dejar de pedalear se respeta
T+=5000; await watch(4200,{p:0}); T+=5000; await traccar(4250); ok(L.last.get(ID).p===0, `H. potencia 0 (sin pedalear) no se sustituye por la anterior: ${L.last.get(ID).p}`);
// I. Código corto del campo Garmin: lo da el registro, no cambia, vale en minúsculas y con guion; uno falso no entra
const reg=async()=>(await L.deviceRegister(new Request('http://x/live/device',{method:'POST',body:JSON.stringify({id:ID,key:K,name:'Sergio'})}))).json();
const c1=(await reg()).code, c2=(await reg()).code;
ok(/^[A-HJ-NP-Z2-9]{8}$/.test(c1||'') && c1===c2, `I. código de 8 (${c1?.replace(/./g,'•')}) y el mismo al volver a registrar`);
const viaCode=async(c)=>L.fetch(new Request(`http://x/live/g/${c}?speedunit=ms&w=1&every=300`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({src:'garmin',lat:lat(4300),lon:-6,t:Math.floor(T/1000),hr:140})}));
T+=400000; let rc=await viaCode(c1.slice(0,4).toLowerCase()+'-'+c1.slice(4)); let jc=await rc.json(); 
ok(rc.status===200 && jc.ch && typeof jc.viewers==='number', `I. el código (minúsculas y guion) emite en el canal: ${rc.status}, viewers=${jc.viewers}`);
rc=await viaCode('ZZZZZZZZ'); ok(rc.status===403, `I. código inventado rechazado: ${rc.status}`);
const st2=await storage.get('gc:'+c1); ok(st2===ID, 'I. el código apunta al canal (no guarda la clave aparte)');
// J. Reloj primero y luego llega Traccar: Traccar toma la posición al momento
T+=5000; await watch(4350); T+=5000; await traccar(4400); ok(Math.abs(L.devs.get(ID).lat-lat(4400))<1e-6, 'J. Traccar manda la posición en cuanto llega, aunque el Garmin empezara antes');
console.log(R.join('\n')); if(R.some(x=>x.startsWith('✗'))) process.exitCode=1;
