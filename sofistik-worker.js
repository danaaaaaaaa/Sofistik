/* SOFiSTiK-Verwindung: rechenintensive Verarbeitung in eigenem Web Worker. */
"use strict";

const progress=(percent,message)=>postMessage({type:"progress",percent,message});
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const num=s=>{const n=Number(String(s).trim().replace(",", "."));return Number.isFinite(n)?n:NaN;};

async function parse(text,unit){
  const lines=String(text||"").trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length) throw Error("Bitte zuerst eine Verformungstabelle einfügen.");
  let delimiter="\t";
  if(!lines[0].includes("\t")) delimiter=lines[0].includes(";")?";":null;
  const split=line=>delimiter?line.split(delimiter).map(x=>x.trim()):line.split(/\s+/);
  const norm=s=>s.toLowerCase().replace(/[\[\]()]/g,"").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
  const header=split(lines[0]).map(norm);
  const find=tests=>header.findIndex(h=>tests.some(t=>h===t||h.startsWith(t+" ")||h.includes(t)));
  let ix=delimiter?find(["x"]):-1, iy=delimiter?find(["y"]):-1, iz=delimiter?find(["uz","u-z","u z","verschiebung z","wz"]):-1;
  let start=0;
  if(ix<0||iy<0||iz<0){ix=0;iy=1;iz=2;}else start=1;
  const points=[],factor=unit==="m"?1000:1;
  for(let block=start;block<lines.length;block+=50){
    const end=Math.min(block+50,lines.length);
    for(let i=block;i<end;i++){
      const c=split(lines[i]); if(c.length<=Math.max(ix,iy,iz))continue;
      const x=num(c[ix]),y=num(c[iy]),z=num(c[iz]);
      if([x,y,z].every(Number.isFinite))points.push({x,y,z:z*factor});
    }
    progress(2+3*end/lines.length,`Lese Verschiebungswerte (${end.toLocaleString("de-DE")} / ${lines.length.toLocaleString("de-DE")}) …`);
    await pause();
  }
  if(points.length<3)throw Error("Es wurden weniger als drei gültige Datenpunkte erkannt. Bitte Spalten X, Y und uz prüfen.");
  const unique=new Map();
  for(const p of points){const key=`${p.x}|${p.y}`;if(unique.has(key))throw Error(`Doppelte Koordinate gefunden: X=${p.x}, Y=${p.y}.`);unique.set(key,p);}
  const pts=[...unique.values()];
  const xs=[...new Set(pts.map(p=>p.x))].sort((a,b)=>a-b),ys=[...new Set(pts.map(p=>p.y))].sort((a,b)=>a-b);
  if(xs.length<2||ys.length<2)throw Error("Es werden mindestens zwei X- und zwei Y-Koordinaten benötigt.");
  return pts;
}

async function triangulate(points){
  // Deterministische Zufallsreihenfolge vermeidet ungünstige Einfügefolgen
  // (z.B. zeilenweise sortierte SOFiSTiK-Knoten), die Bowyer-Watson stark bremsen.
  const ordered=points.slice();
  let seed=2463534242;
  const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
  for(let i=ordered.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[ordered[i],ordered[j]]=[ordered[j],ordered[i]];}

  const minX=Math.min(...ordered.map(p=>p.x)),maxX=Math.max(...ordered.map(p=>p.x));
  const minY=Math.min(...ordered.map(p=>p.y)),maxY=Math.max(...ordered.map(p=>p.y));
  const d=Math.max(maxX-minX,maxY-minY)||1,cx=(minX+maxX)/2,cy=(minY+maxY)/2;
  const pts=ordered.concat([
    {x:cx-20*d,y:cy-10*d,z:0},
    {x:cx,y:cy+20*d,z:0},
    {x:cx+20*d,y:cy-10*d,z:0}
  ]);
  const circle=(a,b,c)=>{
    const A=b.x-a.x,B=b.y-a.y,C=c.x-a.x,D=c.y-a.y;
    const E=A*(a.x+b.x)+B*(a.y+b.y),F=C*(a.x+c.x)+D*(a.y+c.y);
    const den=2*(A*(c.y-a.y)-B*(c.x-a.x));
    if(Math.abs(den)<1e-14)return null;
    const x=((c.y-a.y)*E-(b.y-a.y)*F)/den;
    const y=((b.x-a.x)*F-(c.x-a.x)*E)/den;
    return {x,y,r2:(x-a.x)**2+(y-a.y)**2};
  };
  const makeTri=(ia,ib,ic)=>{
    const cc=circle(pts[ia],pts[ib],pts[ic]);
    return cc?{ia,ib,ic,cx:cc.x,cy:cc.y,r2:cc.r2}:null;
  };
  let tris=[makeTri(points.length,points.length+1,points.length+2)].filter(Boolean);
  const n=points.length;
  for(let pi=0;pi<n;pi++){
    const p=pts[pi],bad=[],boundary=new Map();
    for(let ti=0;ti<tris.length;ti++){
      const t=tris[ti],dx=p.x-t.cx,dy=p.y-t.cy;
      if(dx*dx+dy*dy<=t.r2+Math.max(1,t.r2)*1e-12){
        bad.push(ti);
        for(const [a,b] of [[t.ia,t.ib],[t.ib,t.ic],[t.ic,t.ia]]){
          const lo=Math.min(a,b),hi=Math.max(a,b),key=lo+":"+hi;
          const item=boundary.get(key);
          if(item)item.count++;
          else boundary.set(key,{a,b,count:1});
        }
      }
    }
    const removed=new Uint8Array(tris.length);
    for(const i of bad)removed[i]=1;
    const kept=[];
    for(let i=0;i<tris.length;i++)if(!removed[i])kept.push(tris[i]);
    for(const edge of boundary.values()){
      if(edge.count!==1)continue;
      const tri=makeTri(edge.a,edge.b,pi);
      if(tri)kept.push(tri);
    }
    tris=kept;
    if((pi+1)%25===0||pi===n-1){
      progress(5+25*(pi+1)/n,`Trianguliere Stützpunkte (${pi+1} / ${n}) …`);
      await pause();
    }
  }
  return tris
    .filter(t=>t.ia<n&&t.ib<n&&t.ic<n)
    .map(t=>[pts[t.ia],pts[t.ib],pts[t.ic]]);
}
async function buildIndex(points,triangles){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  const nx=48,ny=48,dx=Math.max(maxX-minX,1e-12),dy=Math.max(maxY-minY,1e-12);
  const bins=Array.from({length:nx*ny},()=>[]);
  const cellX=x=>Math.max(0,Math.min(nx-1,Math.floor((x-minX)/dx*nx)));
  const cellY=y=>Math.max(0,Math.min(ny-1,Math.floor((y-minY)/dy*ny)));
  for(let start=0;start<triangles.length;start+=50){
    const end=Math.min(start+50,triangles.length);
    for(let k=start;k<end;k++){
      const [a,b,c]=triangles[k],den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if(Math.abs(den)<1e-12)continue;
      const tri={a,b,c,den,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y)};
      for(let j=cellY(tri.minY);j<=cellY(tri.maxY);j++)for(let i=cellX(tri.minX);i<=cellX(tri.maxX);i++)bins[j*nx+i].push(tri);
    }
    progress(30+5*end/triangles.length,`Erstelle räumlichen Suchindex (${end} / ${triangles.length}) …`);await pause();
  }
  return{bins,nx,ny,minX,maxX,minY,maxY,dx,dy,cellX,cellY};
}
function interp(idx,x,y){
  const eps=1e-8;
  if(x<idx.minX-eps||x>idx.maxX+eps||y<idx.minY-eps||y>idx.maxY+eps)return NaN;
  for(const tri of idx.bins[idx.cellY(y)*idx.nx+idx.cellX(x)]){
    if(x<tri.minX-eps||x>tri.maxX+eps||y<tri.minY-eps||y>tri.maxY+eps)continue;
    const{a,b,c,den}=tri;
    const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den;
    const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den,w=1-u-v;
    if(u>=-eps&&v>=-eps&&w>=-eps)return u*a.z+v*b.z+w*c.z;
  }
  return NaN;
}
function starts(min,max,extent,step){
  const end=max-extent,a=[];for(let v=min;v<end-1e-8;v+=step)a.push(v);
  a.push(end);return[...new Set(a.map(v=>Number(v.toFixed(9))))];
}
onmessage=async event=>{
  try{
    const{text,L,S,step,unit}=event.data||{};
    if(!(L>0&&S>0&&step>0))throw Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
    const points=await parse(text,unit);
    const xmin=Math.min(...points.map(p=>p.x)),xmax=Math.max(...points.map(p=>p.x));
    const ymin=Math.min(...points.map(p=>p.y)),ymax=Math.max(...points.map(p=>p.y));
    if(xmax-xmin<L||ymax-ymin<S)throw Error("Der Koordinatenbereich ist kleiner als das gewählte Rechteck.");
    const triangles=await triangulate(points);
    if(!triangles.length)throw Error("Die eingegebenen Punkte bilden keine zweidimensionale Fläche. Bitte weitere Koordinaten ergänzen.");
    progress(32,"Räumlichen Suchindex aufbauen …");
    const index=await buildIndex(points,triangles);
    const xx=starts(xmin,xmax,L,step),yy=starts(ymin,ymax,S,step),total=xx.length*yy.length;
    let best=null,valid=0,done=0;
    for(let block=0;block<total;block+=50){
      const end=Math.min(block+50,total);
      for(let k=block;k<end;k++){
        const x=xx[Math.floor(k/yy.length)],y=yy[k%yy.length];
        const a=interp(index,x,y),b=interp(index,x,y+S),c=interp(index,x+L,y),e=interp(index,x+L,y+S);
        if([a,b,c,e].every(Number.isFinite)){const t=Math.abs((e-c)-(b-a));valid++;if(!best||t>best.t)best={x,y,t,a,b,c,e};}
        done++;
      }
      progress(35+60*done/total,`Untersuche Rechtecklagen (${done.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")}) …`);await pause();
    }
    if(!best)throw Error("Für die Rechteck-Eckpunkte konnten keine Werte interpoliert werden.");
    postMessage({type:"result",data:{points,best,valid,count:points.length,xmin,xmax,ymin,ymax}});
  }catch(error){postMessage({type:"error",message:error?.message||String(error)});}
};
