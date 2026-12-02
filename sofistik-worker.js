/* SOFiSTiK-Verwindung: rechenintensive Verarbeitung in eigenem Web Worker. */
"use strict";

const progress=(percent,message)=>postMessage({type:"progress",percent,message});
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const num=s=>{const n=Number(String(s).trim().replace(",", "."));return Number.isFinite(n)?n:NaN;};

async function parse(text,unit){
  const lines=String(text||"").split(/\r?\n/);
  if(!lines.some(x=>x.trim())) throw Error("Bitte zuerst SOFiSTiK-Knotendaten und Elementverknüpfungen einfügen.");
  const factor=unit==="m"?1000:1, nodes=new Map(), elements=new Map();
  let mode="", seenNodeHeader=false, seenElementHeader=false;
  const norm=s=>String(s).toLowerCase().replace(/[\[\]()]/g,"").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
  const nval=s=>{const n=Number(String(s).trim().replace(",","."));return Number.isFinite(n)?n:NaN;};
  const numeric=c=>c.length>0&&c.every(v=>Number.isFinite(nval(v)));
  for(let li=0;li<lines.length;li++){
    const line=lines[li].trim(); if(!line)continue;
    const cells=line.split(/[;\t]+/).length>1?line.split(/[;\t]+/).map(x=>x.trim()):line.split(/\s+/);
    const h=cells.map(norm);
    const has=(term)=>h.some(v=>v===term||v.startsWith(term+" "));
    if(has("knot1")&&has("knot2")&&has("knot3")&&has("knot4")&&has("quad")) {mode="elements";seenElementHeader=true;continue;}
    if(has("knot2")&&has("knot3")&&has("knot4")&&has("knot")&&has("quad")&&h.some(v=>v.startsWith("x"))){mode="combined";seenElementHeader=true;seenNodeHeader=true;continue;}
    if(has("knot")&&h.some(v=>v==="x"||v.startsWith("x "))&&h.some(v=>v==="y"||v.startsWith("y "))&&h.some(v=>v.includes("uz")||v.includes("u-z")||v.includes("verschiebung"))){mode="nodes";seenNodeHeader=true;continue;}
    if(/^[-\s]+$/.test(line)||cells.some(c=>c==="-"))continue;
    if(!numeric(cells))continue;
    if(mode==="combined"&&cells.length>=9){
      const eid=nval(cells[0]), n2=nval(cells[1]),n3=nval(cells[2]),n4=nval(cells[3]), nid=nval(cells[4]);
      const x=nval(cells[5]),y=nval(cells[6]),z=nval(cells[8]);
      if([eid,n2,n3,n4,nid,x,y,z].every(Number.isFinite)){
        addNode(nid,x,y,z);
        addElement(eid,[nid,n2,n3,n4]);
      }
    } else if(mode==="nodes"&&cells.length>=5){
      const [id,x,y,_z,uz]=cells.slice(0,5).map(nval); if([id,x,y,uz].every(Number.isFinite))addNode(id,x,y,uz);
    } else if(mode==="elements"&&cells.length>=5){
      const vals=cells.slice(0,5).map(nval); if(vals.every(Number.isFinite))addElement(vals[0],vals.slice(1,5));
    }
    if((li+1)%500===0){progress(4+4*(li+1)/lines.length,`Lese SOFiSTiK-Knoten und QUAD-Elemente (${li+1} / ${lines.length}) …`);await pause();}
  }
  function addNode(id,x,y,uz){
    const p={id,x,y,z:uz*factor};
    const old=nodes.get(id);
    if(old && (Math.abs(old.x-x)>1e-7||Math.abs(old.y-y)>1e-7||Math.abs(old.z-p.z)>1e-4))throw Error(`Widersprüchliche Daten für Knoten ${id}.`);
    if(!old)nodes.set(id,p);
  }
  function addElement(id,ids){
    if(ids.length===4&&new Set(ids).size===4)elements.set(id,ids);
  }
  if(!seenNodeHeader||nodes.size<4)throw Error("Knotentabelle nicht erkannt. Erwartet: KNOT, X, Y, Z und u-Z.");
  if(!seenElementHeader||!elements.size)throw Error("QUAD-Elementtabelle nicht erkannt. Bitte zusätzlich die Tabelle QUAD, Knot1, Knot2, Knot3, Knot4 einfügen.");
  const validElements=[];let skipped=0;
  for(const [id,ids] of elements){
    const verts=ids.map(n=>nodes.get(n));
    if(verts.some(v=>!v)){skipped++;continue;}
    if(Math.abs(polygonArea(verts))<1e-10){skipped++;continue;}
    validElements.push({id,verts});
  }
  if(!validElements.length)throw Error("Keine QUAD-Elemente haben vier zugeordnete Knoten mit Koordinaten und uz-Werten. Prüfe, ob beide Tabellen denselben Modellstand und dieselben Knoten-IDs verwenden.");
  const points=[...nodes.values()], xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return {points,elements:validElements,skipped,xmin:Math.min(...xs),xmax:Math.max(...xs),ymin:Math.min(...ys),ymax:Math.max(...ys)};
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
    const det=j11*j22-j12*j21;if(Math.abs(det)<1e-14)return NaN;
    xi-=(j22*rx-j12*ry)/det;eta-=(-j21*rx+j11*ry)/det;
  }
  const N=[(1-xi)*(1-eta),(1+xi)*(1-eta),(1+xi)*(1+eta),(1-xi)*(1+eta)].map(a=>a*.25);
  // Reject points outside the reference QUAD; small tolerance handles shared edges.
  if(xi < -1-1e-7||xi>1+1e-7||eta < -1-1e-7||eta>1+1e-7)return NaN;
  return N[0]*p1.z+N[1]*p2.z+N[2]*p3.z+N[3]*p4.z;
}
function elementInterp(idx,x,y){
  const eps=1e-8;if(x<idx.xmin-eps||x>idx.xmax+eps||y<idx.ymin-eps||y>idx.ymax+eps)return NaN;
  const candidates=idx.bins[idx.cy(y)*idx.nx+idx.cx(x)];
  for(const e of candidates){if(x<e.minX-eps||x>e.maxX+eps||y<e.minY-eps||y>e.maxY+eps)continue;const z=quadValue(e,x,y);if(Number.isFinite(z))return z;}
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
    const data=await parse(text,unit),{points,elements,skipped}=data;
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
        const a=elementInterp(index,x,y),b=elementInterp(index,x,y+S),c=elementInterp(index,x+L,y),e=elementInterp(index,x+L,y+S);
        if([a,b,c,e].every(Number.isFinite)){const t=Math.abs((e-c)-(b-a));valid++;if(!best||t>best.t)best={x,y,t,a,b,c,e};}
        done++;
      }
      progress(35+60*done/total,`Untersuche Rechtecklagen in QUAD-Elementen (${done.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")}) …`);await pause();
    }
    if(!best)throw Error("Keine vollständig in QUAD-Elementen liegenden Rechtecklagen gefunden. Prüfe die Deck-Elemente und Knotenabdeckung.");
    postMessage({type:"result",data:{points,best,valid,count:points.length,elementCount:elements.length,skipped,xmin,xmax,ymin,ymax,method:"SOFiSTiK-QUAD4 bilinear isoparametrisch"}});
  }catch(error){postMessage({type:"error",message:error?.message||String(error)});}
};
