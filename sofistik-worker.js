/* SOFiSTiK-Verwindung: rechenintensive Verarbeitung in eigenem Web Worker. */
"use strict";

const progress=(percent,message)=>postMessage({type:"progress",percent,message});
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const num=s=>{const n=Number(String(s).trim().replace(",", "."));return Number.isFinite(n)?n:NaN;};

async function parse(nodeText,elementText,unit){
  const factor=unit==="m"?1000:1,nodes=new Map(),elements=new Map();
  const norm=s=>String(s).toLowerCase().replace(/[\[\]()]/g,"").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
  const value=s=>{const n=Number(String(s).trim().replace(",","."));return Number.isFinite(n)?n:NaN;};
  const rows=text=>String(text||"").split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!/^[-\s]+$/.test(line));
  const cells=line=>line.split(/[;\t]+/).length>1?line.split(/[;\t]+/).map(x=>x.trim()):line.split(/\s+/);
  // SOFiSTiK schreibt Einheiten in Tabellenköpfen als eigene Tokens (z.B. "X [m]").
  // Die Datenzeilen enthalten diese Tokens nicht; daher Einheiten nur im Header entfernen.
  const headerCells=line=>{
    const separated=/[;\t]/.test(line);
    const raw=separated?line.split(/[;\t]+/).map(x=>x.trim()):line.trim().split(/\s+/);
    return raw.filter(x=>!/^\[[^\]]+\]$/.test(x)).map(x=>x.replace(/\s*\[[^\]]+\]\s*/g,"").trim()).filter(Boolean);
  };
  const headerIndex=(h,preds)=>h.findIndex(v=>preds.some(p=>v===p||v.startsWith(p+" ")||v.includes(p)));
  const nr=rows(nodeText); if(!nr.length)throw Error("Bitte die Knotentabelle im ersten Eingabefeld einfügen.");
  let nh=-1,nix=-1,nx=-1,ny=-1,nz=-1,nuz=-1;
  for(let i=0;i<nr.length;i++){
    const h=headerCells(nr[i]).map(norm);
    const id=headerIndex(h,["knot","knotnummer","knoten"]), x=headerIndex(h,["x"]), y=headerIndex(h,["y"]), z=headerIndex(h,["z"]), uz=headerIndex(h,["u-z","uz","u z","verschiebung z","wz"]);
    if(id>=0&&x>=0&&y>=0&&uz>=0){nh=i;nix=id;nx=x;ny=y;nz=z;nuz=uz;break;}
  }
  if(nh<0)throw Error("Knotentabelle nicht erkannt. Erwartete Spalten: KNOT, X, Y, Z und u-Z.");
  for(let i=nh+1;i<nr.length;i++){
    const c=cells(nr[i]); if(c.some(v=>v==="-"))continue;
    const id=value(c[nix]),x=value(c[nx]),y=value(c[ny]),uz=value(c[nuz]);
    if(![id,x,y,uz].every(Number.isFinite))continue;
    const z=nz>=0?value(c[nz]):0;
    const p={id,x,y,z:uz*factor};
    const old=nodes.get(id);
    if(old&&(Math.abs(old.x-x)>1e-7||Math.abs(old.y-y)>1e-7||Math.abs(old.z-p.z)>1e-4))throw Error(`Widersprüchliche Daten für Knoten ${id}.`);
    if(!old)nodes.set(id,p);
    if((i-nh)%500===0){progress(4+6*(i-nh)/nr.length,`Lese Knotentabelle (${i-nh} / ${nr.length-nh-1}) …`);await pause();}
  }
  const er=rows(elementText);if(!er.length)throw Error("Bitte die QUAD-Elementtabelle im zweiten Eingabefeld einfügen.");
  let eh=-1,eid=-1,ek=[];
  for(let i=0;i<er.length;i++){
    const h=headerCells(er[i]).map(norm);
    const quad=headerIndex(h,["quad"]),ks=[1,2,3,4].map(n=>headerIndex(h,[`knot${n}`,`knoten${n}`]));
    if(quad>=0&&ks.every(k=>k>=0)){eh=i;eid=quad;ek=ks;break;}
  }
  if(eh<0)throw Error("QUAD-Tabelle nicht erkannt. Erwartete Spalten: QUAD, Knot1, Knot2, Knot3 und Knot4.");
  for(let i=eh+1;i<er.length;i++){
    const c=cells(er[i]);if(c.some(v=>v==="-"))continue;
    const vals=[eid,...ek].map(j=>value(c[j]));if(!vals.every(Number.isFinite))continue;
    const [id,...ids]=vals;if(new Set(ids).size===4)elements.set(id,ids);
    if((i-eh)%500===0){progress(10+8*(i-eh)/er.length,`Lese QUAD-Elemente (${i-eh} / ${er.length-eh-1}) …`);await pause();}
  }
  if(nodes.size<4)throw Error("Weniger als vier gültige Knoten in der Knotentabelle erkannt.");
  if(!elements.size)throw Error("Keine gültigen QUAD4-Elemente in der Elementtabelle erkannt.");
  const validElements=[];let skipped=0;
  for(const [id,ids] of elements){
    const verts=ids.map(n=>nodes.get(n));
    if(verts.some(v=>!v)){skipped++;continue;}
    if(Math.abs(polygonArea(verts))<1e-10){skipped++;continue;}
    validElements.push({id,verts});
  }
  if(!validElements.length)throw Error("Keine QUAD-Elemente haben vier zugeordnete Knoten mit Koordinaten und uz-Werten. Prüfe Modellstand und Knoten-IDs.");
  const points=[...nodes.values()],xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return{points,elements:validElements,skipped,xmin:Math.min(...xs),xmax:Math.max(...xs),ymin:Math.min(...ys),ymax:Math.max(...ys)};
  function polygonArea(v){let a=0;for(let i=0;i<4;i++){const p=v[i],q=v[(i+1)%4];a+=p.x*q.y-q.x*p.y;}return a/2;}
}
function buildElementIndex(elements,bounds){
  const nx=64,ny=64,dx=Math.max(bounds.xmax-bounds.xmin,1e-12),dy=Math.max(bounds.ymax-bounds.ymin,1e-12);
  const bins=Array.from({length:nx*ny},()=>[]);
  const cx=x=>Math.max(0,Math.min(nx-1,Math.floor((x-bounds.xmin)/dx*nx)));
  const cy=y=>Math.max(0,Math.min(ny-1,Math.floor((y-bounds.ymin)/dy*ny)));
  const indexed=[];
  for(const el of elements){
    const v=el.verts, e={id:el.id,v,minX:Math.min(...v.map(p=>p.x)),maxX:Math.max(...v.map(p=>p.x)),minY:Math.min(...v.map(p=>p.y)),maxY:Math.max(...v.map(p=>p.y))};
    indexed.push(e);
    for(let j=cy(e.minY);j<=cy(e.maxY);j++)for(let i=cx(e.minX);i<=cx(e.maxX);i++)bins[j*nx+i].push(e);
  }
  return{nx,ny,dx,dy,bins,cx,cy,...bounds};
}
function quadValue(e,x,y){
  const [p1,p2,p3,p4]=e.v;
  // Invert the bilinear isoparametric mapping (xi,eta) -> (x,y) by Newton iteration.
  let xi=0,eta=0;
  for(let it=0;it<24;it++){
    const N=[(1-xi)*(1-eta),(1+xi)*(1-eta),(1+xi)*(1+eta),(1-xi)*(1+eta)].map(a=>a*.25);
    const Nx=[-(1-eta),(1-eta),(1+eta),-(1+eta)].map(a=>a*.25);
    const Ne=[-(1-xi),-(1+xi),(1+xi),(1-xi)].map(a=>a*.25);
    const xx=N[0]*p1.x+N[1]*p2.x+N[2]*p3.x+N[3]*p4.x, yy=N[0]*p1.y+N[1]*p2.y+N[2]*p3.y+N[3]*p4.y;
    const rx=xx-x,ry=yy-y;if(Math.hypot(rx,ry)<1e-9)break;
    const j11=Nx[0]*p1.x+Nx[1]*p2.x+Nx[2]*p3.x+Nx[3]*p4.x,j12=Ne[0]*p1.x+Ne[1]*p2.x+Ne[2]*p3.x+Ne[3]*p4.x;
    const j21=Nx[0]*p1.y+Nx[1]*p2.y+Nx[2]*p3.y+Nx[3]*p4.y,j22=Ne[0]*p1.y+Ne[1]*p2.y+Ne[2]*p3.y+Ne[3]*p4.y;
    const det=j11*j22-j12*j21;if(Math.abs(det)<1e-14)return null;
    xi-=(j22*rx-j12*ry)/det;eta-=(-j21*rx+j11*ry)/det;
  }
  const N=[(1-xi)*(1-eta),(1+xi)*(1-eta),(1+xi)*(1+eta),(1-xi)*(1+eta)].map(a=>a*.25);
  // Reject points outside the reference QUAD; small tolerance handles shared edges.
  if(xi < -1-1e-7||xi>1+1e-7||eta < -1-1e-7||eta>1+1e-7)return null;
  return {z:N[0]*p1.z+N[1]*p2.z+N[2]*p3.z+N[3]*p4.z,weights:N};
}
function elementInterp(idx,x,y){
  const eps=1e-8;if(x<idx.xmin-eps||x>idx.xmax+eps||y<idx.ymin-eps||y>idx.ymax+eps)return null;
  const candidates=idx.bins[idx.cy(y)*idx.nx+idx.cx(x)];
  for(const e of candidates){
    if(x<e.minX-eps||x>e.maxX+eps||y<e.minY-eps||y>e.maxY+eps)continue;
    // If the requested point coincides with a mesh vertex, report it as that node,
    // not as an interpolated value from whichever adjacent element was searched first.
    const exact=e.v.find(p=>Math.hypot(p.x-x,p.y-y)<=1e-8);
    if(exact)return {z:exact.z,nodeId:exact.id,elementId:e.id,nodeIds:e.v.map(p=>p.id),weights:null};
    const result=quadValue(e,x,y);
    if(result&&Number.isFinite(result.z))return {z:result.z,nodeId:null,elementId:e.id,nodeIds:e.v.map(p=>p.id),weights:result.weights};
  }
  return null;
}
function starts(min,max,extent,step){
  const end=max-extent,a=[];for(let v=min;v<end-1e-8;v+=step)a.push(v);
  a.push(end);return[...new Set(a.map(v=>Number(v.toFixed(9))))];
}
onmessage=async event=>{
  try{
    const{nodeText,elementText,L,S,step,unit}=event.data||{};
    if(!(L>0&&S>0&&step>0))throw Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
    const data=await parse(nodeText,elementText,unit),{points,elements,skipped}=data;
    const {xmin,xmax,ymin,ymax}=data;
    if(xmax-xmin<L||ymax-ymin<S)throw Error("Der Koordinatenbereich ist kleiner als das gewählte Rechteck.");
    progress(30,"Elementbezogenen Suchindex aufbauen …");
    const index=buildElementIndex(elements,{xmin,xmax,ymin,ymax});
    const xx=starts(xmin,xmax,L,step),yy=starts(ymin,ymax,S,step),total=xx.length*yy.length;
    let best=null,valid=0,done=0;
    for(let block=0;block<total;block+=50){
      const end=Math.min(block+50,total);
      for(let k=block;k<end;k++){
        const x=xx[Math.floor(k/yy.length)],y=yy[k%yy.length];
        const pa=elementInterp(index,x,y),pb=elementInterp(index,x,y+S),pc=elementInterp(index,x+L,y),pe=elementInterp(index,x+L,y+S);
        if([pa,pb,pc,pe].every(p=>p&&Number.isFinite(p.z))){const {a,b,c,e}={a:pa.z,b:pb.z,c:pc.z,e:pe.z};const t=Math.abs((e-c)-(b-a));valid++;if(!best||t>best.t)best={x,y,t,a,b,c,e,cornerSources:[pa,pb,pc,pe]};}
        done++;
      }
      progress(35+60*done/total,`Untersuche Rechtecklagen in QUAD-Elementen (${done.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")}) …`);await pause();
    }
    if(!best)throw Error("Keine vollständig in QUAD-Elementen liegenden Rechtecklagen gefunden. Prüfe die Deck-Elemente und Knotenabdeckung.");
    postMessage({type:"result",data:{points,best,valid,count:points.length,elementCount:elements.length,skipped,xmin,xmax,ymin,ymax,method:"SOFiSTiK-QUAD4 bilinear isoparametrisch"}});
  }catch(error){postMessage({type:"error",message:error?.message||String(error)});}
};
