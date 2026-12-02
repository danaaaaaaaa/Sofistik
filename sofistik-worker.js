/* SOFiSTiK-Verwindung: elementbezogene Auswertung getrennt je Lastfall. */
"use strict";
const progress=(percent,message)=>postMessage({type:"progress",percent,message});
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const num=s=>{const n=Number(String(s).trim().replace(",","."));return Number.isFinite(n)?n:NaN;};
const norm=s=>String(s).toLowerCase().replace(/[\[\]()]/g,"").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
const rows=text=>String(text||"").split(/\r?\n/).map(line=>line.trim()).filter(line=>line&&!/^[-\s]+$/.test(line));
const cells=line=>line.split(/[;\t]+/).length>1?line.split(/[;\t]+/).map(x=>x.trim()):line.split(/\s+/);
function headerCells(line){const separated=/[;\t]/.test(line);const raw=separated?line.split(/[;\t]+/).map(x=>x.trim()):line.trim().split(/\s+/);return raw.filter(x=>!/^\[[^\]]+\]$/.test(x)).map(x=>x.replace(/\s*\[[^\]]+\]\s*/g,"").trim()).filter(Boolean);}
function polygonArea(v){let a=0;for(let i=0;i<4;i++){const p=v[i],q=v[(i+1)%4];a+=p.x*q.y-q.x*p.y;}return a/2;}
async function parse(nodeText,elementText,unit){
  const factor=unit==="m"?1000:1, cases=new Map(), erows=rows(elementText), nr=rows(nodeText);
  if(!nr.length)throw Error("Bitte die Knotentabelle im ersten Eingabefeld einfügen.");
  let headerAt=-1, hasLoadCases=false;
  for(let i=0;i<nr.length;i++){
    const h=headerCells(nr[i]).map(norm);
    const isNodes=h.some(v=>v==="knot"||v==="knoten")&&h.some(v=>v==="x")&&h.some(v=>v==="y")&&h.some(v=>v==="uz"||v==="u-z"||v==="u z"||v.includes("verschiebung z"));
    if(isNodes){headerAt=i;hasLoadCases=h.includes("lf")&&h.includes("lf-name");break;}
  }
  if(headerAt<0)throw Error("Knotentabelle nicht erkannt. Erwartete KNOT, X, Y, Z und u-Z; Mehrlastfallformat: LF, LF-Name, KNOT, X, Y, Z, u-Z.");
  if(!hasLoadCases)throw Error("Bitte Knotendaten im Mehrlastfallformat eingeben: LF, LF-Name, KNOT, X [m], Y [m], Z [m], u-Z [mm].");
  for(let i=headerAt+1;i<nr.length;i++){
    const c=cells(nr[i]);if(c.some(v=>v==="-"))continue;
    let lf,name,nodeId,x,y,z,uz;
    const separated=/[;\t]/.test(nr[i]);
    if(separated){
      const vals=c;
      if(vals.length<7)continue;
      lf=String(vals[0]).trim();name=String(vals[1]).trim();nodeId=num(vals[2]);x=num(vals[3]);y=num(vals[4]);z=num(vals[5]);uz=num(vals[6]);
    } else {
      // LF-Name kann Leerzeichen enthalten: die letzten fünf Felder sind immer KNOT, X, Y, Z, u-Z.
      if(c.length<7)continue;
      const tail=c.slice(-5), nums=tail.map(num);
      if(!nums.every(Number.isFinite))continue;
      lf=String(c[0]);name=c.slice(1,-5).join(" ").trim()||`Lastfall ${lf}`;
      [nodeId,x,y,z,uz]=nums;
    }
    if(!lf||![nodeId,x,y,z,uz].every(Number.isFinite))continue;
    if(!cases.has(lf))cases.set(lf,{loadCase:lf,name,nodes:new Map()});
    const group=cases.get(lf);
    if(group.name!==name)throw Error(`Für Lastfall ${lf} wurden unterschiedliche Lastfallnamen gefunden: „${group.name}“ und „${name}“.`);
    const p={id:nodeId,x,y,z:uz*factor};
    const old=group.nodes.get(nodeId);
    if(old&&(Math.abs(old.x-x)>1e-7||Math.abs(old.y-y)>1e-7||Math.abs(old.z-p.z)>1e-4))throw Error(`Widersprüchliche Knotendaten für Knoten ${nodeId} im Lastfall ${lf}.`);
    if(!old)group.nodes.set(nodeId,p);
    if((i-headerAt)%1000===0){progress(3+4*(i-headerAt)/nr.length,`Lese Knotenwerte für ${cases.size} Lastfall/Lastfälle …`);await pause();}
  }
  if(!cases.size)throw Error("Keine gültigen Knoten-Datensätze mit Lastfallangabe gefunden.");
  if(!erows.length)throw Error("Bitte die QUAD-Elementtabelle im zweiten Eingabefeld einfügen.");
  let eh=-1,eid=-1,ek=[];
  for(let i=0;i<erows.length;i++){
    const h=headerCells(erows[i]).map(norm),quad=h.findIndex(v=>v==="quad"),ks=[1,2,3,4].map(n=>h.findIndex(v=>v===`knot${n}`||v===`knoten${n}`));
    if(quad>=0&&ks.every(k=>k>=0)){eh=i;eid=quad;ek=ks;break;}
  }
  if(eh<0)throw Error("QUAD-Tabelle nicht erkannt. Erwartete Spalten: QUAD, Knot1, Knot2, Knot3 und Knot4.");
  const elements=new Map();
  for(let i=eh+1;i<erows.length;i++){
    const c=cells(erows[i]);if(c.some(v=>v==="-"))continue;
    const vals=[eid,...ek].map(j=>num(c[j]));if(!vals.every(Number.isFinite))continue;
    const [id,...ids]=vals;if(new Set(ids).size===4)elements.set(id,ids);
  }
  if(!elements.size)throw Error("Keine gültigen QUAD4-Elemente in der Elementtabelle erkannt.");
  const parsed=[];
  for(const group of cases.values()){
    if(group.nodes.size<4){parsed.push({...group,points:[...group.nodes.values()],elements:[],skipped:elements.size,error:"Weniger als vier gültige Knoten im Lastfall."});continue;}
    const validElements=[];let skipped=0;
    for(const [id,ids] of elements){const verts=ids.map(n=>group.nodes.get(n));if(verts.some(v=>!v)||Math.abs(polygonArea(verts))<1e-10){skipped++;continue;}validElements.push({id,verts});}
    const points=[...group.nodes.values()];
    parsed.push({...group,points,elements:validElements,skipped});
  }
  return{cases:parsed,elementCount:elements.size};
}
function buildElementIndex(elements,bounds){
  const nx=64,ny=64,dx=Math.max(bounds.xmax-bounds.xmin,1e-12),dy=Math.max(bounds.ymax-bounds.ymin,1e-12),bins=Array.from({length:nx*ny},()=>[]),cx=x=>Math.max(0,Math.min(nx-1,Math.floor((x-bounds.xmin)/dx*nx))),cy=y=>Math.max(0,Math.min(ny-1,Math.floor((y-bounds.ymin)/dy*ny))),indexed=[];
  for(const el of elements){const v=el.verts,e={id:el.id,v,minX:Math.min(...v.map(p=>p.x)),maxX:Math.max(...v.map(p=>p.x)),minY:Math.min(...v.map(p=>p.y)),maxY:Math.max(...v.map(p=>p.y))};indexed.push(e);for(let j=cy(e.minY);j<=cy(e.maxY);j++)for(let i=cx(e.minX);i<=cx(e.maxX);i++)bins[j*nx+i].push(e);}
  return{nx,ny,dx,dy,bins,cx,cy,...bounds};
}
function quadValue(e,x,y){
  const[p1,p2,p3,p4]=e.v;let xi=0,eta=0;
  for(let it=0;it<24;it++){
    const N=[(1-xi)*(1-eta),(1+xi)*(1-eta),(1+xi)*(1+eta),(1-xi)*(1+eta)].map(a=>a*.25),Nx=[-(1-eta),(1-eta),(1+eta),-(1+eta)].map(a=>a*.25),Ne=[-(1-xi),-(1+xi),(1+xi),(1-xi)].map(a=>a*.25);
    const xx=N[0]*p1.x+N[1]*p2.x+N[2]*p3.x+N[3]*p4.x,yy=N[0]*p1.y+N[1]*p2.y+N[2]*p3.y+N[3]*p4.y,rx=xx-x,ry=yy-y;if(Math.hypot(rx,ry)<1e-9)break;
    const j11=Nx[0]*p1.x+Nx[1]*p2.x+Nx[2]*p3.x+Nx[3]*p4.x,j12=Ne[0]*p1.x+Ne[1]*p2.x+Ne[2]*p3.x+Ne[3]*p4.x,j21=Nx[0]*p1.y+Nx[1]*p2.y+Nx[2]*p3.y+Nx[3]*p4.y,j22=Ne[0]*p1.y+Ne[1]*p2.y+Ne[2]*p3.y+Ne[3]*p4.y,det=j11*j22-j12*j21;if(Math.abs(det)<1e-14)return null;xi-=(j22*rx-j12*ry)/det;eta-=(-j21*rx+j11*ry)/det;
  }
  const N=[(1-xi)*(1-eta),(1+xi)*(1-eta),(1+xi)*(1+eta),(1-xi)*(1+eta)].map(a=>a*.25);if(xi < -1-1e-7||xi>1+1e-7||eta < -1-1e-7||eta>1+1e-7)return null;return{z:N[0]*p1.z+N[1]*p2.z+N[2]*p3.z+N[3]*p4.z,weights:N};
}
function elementInterp(idx,x,y){
  const eps=1e-8;if(x<idx.xmin-eps||x>idx.xmax+eps||y<idx.ymin-eps||y>idx.ymax+eps)return null;
  for(const e of idx.bins[idx.cy(y)*idx.nx+idx.cx(x)]){if(x<e.minX-eps||x>e.maxX+eps||y<e.minY-eps||y>e.maxY+eps)continue;const exact=e.v.find(p=>Math.hypot(p.x-x,p.y-y)<=1e-8);if(exact)return{z:exact.z,nodeId:exact.id,elementId:e.id,nodeIds:e.v.map(p=>p.id),weights:null};const r=quadValue(e,x,y);if(r&&Number.isFinite(r.z))return{z:r.z,nodeId:null,elementId:e.id,nodeIds:e.v.map(p=>p.id),weights:r.weights};}return null;
}
function starts(min,max,extent,step){const end=max-extent,a=[];for(let v=min;v<end-1e-8;v+=step)a.push(v);a.push(end);return[...new Set(a.map(v=>Number(v.toFixed(9))))];}
async function calcCase(group,L,S,step,progressBase,progressSpan){
  if(group.error)return{loadCase:group.loadCase,name:group.name,error:group.error,count:group.points.length,valid:0,elementCount:0,skipped:group.skipped};
  const points=group.points,elements=group.elements;if(!elements.length)return{loadCase:group.loadCase,name:group.name,error:"Keine QUAD-Elemente mit vollständigen Knotendaten in diesem Lastfall gefunden.",count:points.length,valid:0,elementCount:0,skipped:group.skipped};
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),bounds={xmin:Math.min(...xs),xmax:Math.max(...xs),ymin:Math.min(...ys),ymax:Math.max(...ys)};
  if(bounds.xmax-bounds.xmin<L||bounds.ymax-bounds.ymin<S)return{loadCase:group.loadCase,name:group.name,error:"Koordinatenbereich kleiner als Rechteckmaß.",count:points.length,valid:0,elementCount:elements.length,skipped:group.skipped};
  const index=buildElementIndex(elements,bounds),xx=starts(bounds.xmin,bounds.xmax,L,step),yy=starts(bounds.ymin,bounds.ymax,S,step),total=xx.length*yy.length;let best=null,valid=0;
  for(let block=0;block<total;block+=100){const end=Math.min(block+100,total);for(let k=block;k<end;k++){const x=xx[Math.floor(k/yy.length)],y=yy[k%yy.length],pa=elementInterp(index,x,y),pb=elementInterp(index,x,y+S),pc=elementInterp(index,x+L,y),pe=elementInterp(index,x+L,y+S);if([pa,pb,pc,pe].every(p=>p&&Number.isFinite(p.z))){const a=pa.z,b=pb.z,c=pc.z,e=pe.z,t=Math.abs((e-c)-(b-a));valid++;if(!best||t>best.t)best={x,y,t,a,b,c,e,cornerSources:[pa,pb,pc,pe]};}}
    const done=end;progress(progressBase+progressSpan*done/total,`Lastfall ${group.loadCase} (${group.name}): untersuche Rechtecklagen ${done.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")} …`);await pause();}
  if(!best)return{loadCase:group.loadCase,name:group.name,error:"Keine vollständig von QUAD-Elementen abgedeckte Rechtecklage gefunden.",count:points.length,valid,elementCount:elements.length,skipped:group.skipped};
  return{loadCase:group.loadCase,name:group.name,points,best,valid,count:points.length,elementCount:elements.length,skipped:group.skipped,...bounds,method:"SOFiSTiK-QUAD4 bilinear isoparametrisch"};
}
onmessage=async event=>{try{
  const{nodeText,elementText,L,S,step,unit}=event.data||{};if(!(L>0&&S>0&&step>0))throw Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
  progress(1,"Lastfälle und Eingabedaten werden erkannt …");const parsed=await parse(nodeText,elementText,unit),total=parsed.cases.length;progress(8,`${total} Lastfall/Lastfälle erkannt; QUAD-Elemente werden je Fall zugeordnet …`);
  const cases=[];for(let i=0;i<total;i++){const base=10+85*i/total,span=85/total;cases.push(await calcCase(parsed.cases[i],L,S,step,base,span));}
  const validCases=cases.filter(c=>c.best);if(!validCases.length)throw Error("Für keinen Lastfall wurde eine gültige, vollständig abgedeckte Rechtecklage gefunden. Details stehen in der Fallübersicht.");
  const governing=validCases.reduce((a,b)=>b.best.t>a.best.t?b:a);
  progress(98,"Fallübersicht wird erstellt …");postMessage({type:"result",data:{cases,governingLoadCase:governing.loadCase,totalLoadCases:cases.length,elementCount:parsed.elementCount}});
}catch(error){postMessage({type:"error",message:error?.message||String(error)});}};
