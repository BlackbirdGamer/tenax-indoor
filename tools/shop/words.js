const ot=require('opentype.js'),fs=require('fs');const B=require('./brands.js');
const out={};
for(const b of B){const f=ot.loadSync('fonts/'+b.font+'.ttf');const size=100,ls=b.ls*100/54;
 const gl=f.stringToGlyphs(b.word);let x=0;const p=new ot.Path();
 gl.forEach((g,i)=>{const gp=g.getPath(x,0,size);p.extend(gp);let adv=g.advanceWidth*size/f.unitsPerEm;if(i<gl.length-1)adv+=f.getKerningValue(g,gl[i+1])*size/f.unitsPerEm;x+=adv+ls});
 const bb=p.getBoundingBox();
 for(const c of p.commands){for(const k of ['x','x1','x2']) if(c[k]!=null)c[k]-=bb.x1;for(const k of ['y','y1','y2']) if(c[k]!=null)c[k]-=bb.y1;}
 out[b.id]={d:p.toPathData(1),w:+(bb.x2-bb.x1).toFixed(1),h:+(bb.y2-bb.y1).toFixed(1)};}
const src=fs.readFileSync('/home/user/tenax-indoor/js/shop-brands.js','utf8');
const m=src.match(/export const BRANDS = (\[[\s\S]*\]);/);const arr=JSON.parse(m[1]);
for(const a of arr)a.word=out[a.id];
fs.writeFileSync('/home/user/tenax-indoor/js/shop-brands.js','// Marcas ficticias de la tienda (símbolos y logotipos en trazos generados desde tools/shop/brands.js y words.js)\nexport const BRANDS = '+JSON.stringify(arr)+';\n');
console.log(Object.entries(out).map(([k,v])=>k+' '+v.w+'x'+v.h).join('\n'));
