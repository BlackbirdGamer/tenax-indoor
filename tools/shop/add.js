const ot=require('opentype.js'),fs=require('fs');const B=require('./brands.js');
const file='/home/user/tenax-indoor/js/shop-brands.js';
const src=fs.readFileSync(file,'utf8');const arr=JSON.parse(src.match(/export const BRANDS = (\[[\s\S]*\]);/)[1]);
const have=new Set(arr.map(a=>a.id));
for(const b of B){ if(have.has(b.id)) continue;
 const f=ot.loadSync('fonts/'+b.font+'.ttf');const size=100,ls=b.ls*100/54;
 const gl=f.stringToGlyphs(b.word);let x=0;const p=new ot.Path();
 gl.forEach((g,i)=>{p.extend(g.getPath(x,0,size));let adv=g.advanceWidth*size/f.unitsPerEm;if(i<gl.length-1)adv+=f.getKerningValue(g,gl[i+1])*size/f.unitsPerEm;x+=adv+ls});
 const bb=p.getBoundingBox();
 for(const c of p.commands){for(const k of ['x','x1','x2']) if(c[k]!=null)c[k]-=bb.x1;for(const k of ['y','y1','y2']) if(c[k]!=null)c[k]-=bb.y1;}
 arr.push({id:b.id,name:b.name,cat:b.cat,color:b.c.a,svg:`<svg viewBox="0 0 100 100" aria-hidden="true">${b.sym(b.c).replace(/\s*\n\s*/g,'')}</svg>`,word:{d:p.toPathData(1),w:+(bb.x2-bb.x1).toFixed(1),h:+(bb.y2-bb.y1).toFixed(1)}});
 console.log('nueva',b.id);
}
fs.writeFileSync(file,src.replace(/export const BRANDS = \[[\s\S]*\];/,'export const BRANDS = '+JSON.stringify(arr)+';'));
