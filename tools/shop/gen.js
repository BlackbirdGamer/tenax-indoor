const ot=require('opentype.js'),fs=require('fs');
const B=require('./brands.js');fs.mkdirSync('out',{recursive:true});
const fonts={};const F=n=>fonts[n]||(fonts[n]=ot.loadSync('fonts/'+n+'.ttf'));
function text(font,str,x,y,size,ls){const f=F(font);let d='',cx=x,minX=1e9,maxX=-1e9;
 const glyphs=f.stringToGlyphs(str);for(let i=0;i<glyphs.length;i++){const g=glyphs[i];const p=g.getPath(cx,y,size);d+=p.toPathData(2);const bb=p.getBoundingBox();if(bb.x2>bb.x1){minX=Math.min(minX,bb.x1);maxX=Math.max(maxX,bb.x2)}
 let adv=g.advanceWidth*size/f.unitsPerEm;if(i<glyphs.length-1)adv+=f.getKerningValue(g,glyphs[i+1])*size/f.unitsPerEm;cx+=adv+ls}
 return {d,w:maxX-x};}
const out={};
for(const b of B){const sym=b.sym(b.c);
 const ws=b.word.length>8?50:58; const t=text(b.font,b.word,118,b.sub?64:72,ws,b.ls);
 let sub=null;if(b.sub){sub=text(b.font,b.sub,120,92,18,b.ls+3)}
 const W=Math.ceil(Math.max(t.w,sub?sub.w:0)+118+6);
 const lock=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 100" width="${W*2}" height="200"><title>${b.name}</title><g>${sym}</g><path d="${t.d}" fill="${b.c.ink}"/>${sub?`<path d="${sub.d}" fill="${b.c.a==b.c.ink?b.c.b:b.c.a}"/>`:''}</svg>`;
 const s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="400" height="400"><title>${b.name}</title>${sym}</svg>`;
 fs.writeFileSync(`out/${b.id}.svg`,lock);fs.writeFileSync(`out/${b.id}-simbolo.svg`,s);out[b.id]={lock,s,W};}
fs.writeFileSync('out/_all.json',JSON.stringify(out));
let h='<html><body style="margin:0;background:#fff;display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:20px">'+B.map(b=>`<div style="display:flex;gap:10px;align-items:center;border:1px solid #ddd;padding:10px"><img src="${b.id}-simbolo.svg" height=90><img src="${b.id}.svg" height=70></div>`).join('')+'</body></html>';
fs.writeFileSync('out/preview.html',h);
