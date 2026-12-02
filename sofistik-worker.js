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

function normalizeGroups(groups,cases){
  const known=new Set(cases.map(c=>String(c.loadCase))), used=new Map(), result={};
  for(const [rawGroup,rawIds] of Object.entries(groups||{})){
    const group=String(rawGroup).trim();if(!/^[A-Za-z][A-Za-z0-9_-]*$/.test(group))throw Error(`Ungültiger Exklusivgruppenname: ${group}`);
    const ids=[...new Set((rawIds||[]).map(x=>String(Number(x))))];if(!ids.length)continue;
    for(const id of ids){if(!known.has(id))throw Error(`Lastfall ${id} in Gruppe ${group} ist in der Knotentabelle nicht vorhanden.`);if(used.has(id))throw Error(`Lastfall ${id} ist mehreren Exklusivgruppen (${used.get(id)} und ${group}) zugeordnet.`);used.set(id,group);}
    result[group]=ids;
  }
  return result;
}
function combineSelected(cases,ids,label,loadCase){
  const selected=new Set(ids), reference=cases[0], nodes=new Map([...reference.nodes].map(([id,p])=>[String(id),{...p,z:0}]));
  for(const c of cases)if(selected.has(String(c.loadCase)))for(const p of c.points){const q=nodes.get(String(p.id));if(q)q.z+=p.z;}
  const points=[...nodes.values()];
  return{loadCase,name:label,points,nodes,elements:reference.elements.map(e=>({id:e.id,verts:e.verts.map(v=>({...nodes.get(String(v.id))}))})),skipped:reference.skipped,sourceLoadCases:[...selected]};
}
async function calcEnvelopes(groups,rawGroups,rawPersistent,L,S,step){
  const failed=groups.filter(c=>c.error);if(failed.length)throw Error(`Superposition abgebrochen: ungültige/unvollständige Lastfalldaten: ${failed.map(c=>`LF ${c.loadCase}: ${c.error}`).join("; ")}`);
  const valid=groups;
  if(!valid.length)throw Error("Keine Lastfälle mit gültigen QUAD-Elementdaten.");
  const ref=valid[0];
  for(const c of valid){
    if(c.nodes.size!==ref.nodes.size)throw Error(`Lastfall ${c.loadCase} enthält nicht denselben vollständigen Knotenbestand wie LF ${ref.loadCase}. Nur vollständige Einzellastfallfelder lassen sich superponieren.`);
    for(const [id,p] of ref.nodes){const q=c.nodes.get(id);if(!q||Math.abs(q.x-p.x)>1e-7||Math.abs(q.y-p.y)>1e-7)throw Error(`Knotenbestand oder Koordinaten unterscheiden sich zwischen LF ${ref.loadCase} und LF ${c.loadCase} (Knoten ${id}). Keine Superposition durchgeführt.`);}
  }
  const exclusive=normalizeGroups(rawGroups,valid), membership=new Map();for(const [g,ids] of Object.entries(exclusive))for(const id of ids)membership.set(id,g);
  const knownIds=new Set(valid.map(c=>String(c.loadCase)));
  const persistent=new Set((rawPersistent||[]).map(id=>String(Number(id))));
  for(const id of persistent)if(!knownIds.has(id))throw Error(`Als ständig markierter Lastfall ${id} ist in der Knotentabelle nicht vorhanden.`);
  for(const [g,ids] of Object.entries(exclusive)){
    const fixed=ids.filter(id=>persistent.has(id));
    if(fixed.length>1)throw Error(`In der Alternativgruppe ${g} sind mehrere Lastfälle als ständig markiert (${fixed.join(", ")}). Markiere höchstens eine Alternative als ständig.`);
  }
  const x=ref.points.map(p=>p.x),y=ref.points.map(p=>p.y),bounds={xmin:Math.min(...x),xmax:Math.max(...x),ymin:Math.min(...y),ymax:Math.max(...y)};
  if(bounds.xmax-bounds.xmin<L||bounds.ymax-bounds.ymin<S)throw Error("Koordinatenbereich kleiner als Rechteckmaß.");
  const indexes=new Map(valid.map(c=>[String(c.loadCase),buildElementIndex(c.elements,bounds)]));
  const xx=starts(bounds.xmin,bounds.xmax,L,step),yy=starts(bounds.ymin,bounds.ymax,S,step),total=xx.length*yy.length;
  let maxPos=null,minNeg=null,validWindows=0;
  for(let block=0;block<total;block+=75){const finish=Math.min(block+75,total);
    for(let k=block;k<finish;k++){
      const x0=xx[Math.floor(k/yy.length)],y0=yy[k%yy.length],contrib=[];let covered=true;
      for(const c of valid){const idx=indexes.get(String(c.loadCase)),a=elementInterp(idx,x0,y0),b=elementInterp(idx,x0,y0+S),cc=elementInterp(idx,x0+L,y0),d=elementInterp(idx,x0+L,y0+S);if(![a,b,cc,d].every(p=>p&&Number.isFinite(p.z))){covered=false;break;}contrib.push({id:String(c.loadCase),d:(d.z-cc.z)-(b.z-a.z)});}
      if(!covered)continue;validWindows++;
      const choose=(positive)=>{
        // Permanent actions are included unconditionally in every candidate.
        const chosen=[...persistent];
        const signedBenefit=v=>positive?v:-v;
        for(const c of valid){const id=String(c.loadCase),v=contrib.find(q=>q.id===id).d,g=membership.get(id);
          if(!g&&!persistent.has(id)&&signedBenefit(v)>0)chosen.push(id);
        }
        for(const [g,ids] of Object.entries(exclusive)){
          const fixed=ids.find(id=>persistent.has(id));
          if(fixed)continue; // exactly one persistent alternative fixes this group
          let best=null;for(const id of ids){const v=contrib.find(q=>q.id===id).d;if(!best||signedBenefit(v)>signedBenefit(best.v))best={id,v};}
          if(best&&signedBenefit(best.v)>0)chosen.push(best.id);
        }
        const value=contrib.filter(q=>chosen.includes(q.id)).reduce((a,q)=>a+q.d,0);return{value,chosen};
      };
      const pos=choose(true),neg=choose(false);
      if(!maxPos||pos.value>maxPos.value)maxPos={...pos,x:x0,y:y0};
      if(!minNeg||neg.value<minNeg.value)minNeg={...neg,x:x0,y:y0};
    }
    progress(10+70*finish/total,`Prüfe Rechtecklagen und Lastfallhüllen ${finish.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")} …`);await pause();
  }
  if(!validWindows)throw Error("Keine vollständig von QUAD-Elementen abgedeckte Rechtecklage gefunden.");
  const make=(env,id,name)=>{
    const c=combineSelected(valid,env.chosen,`${name}: ${env.chosen.map(v=>{const q=valid.find(z=>String(z.loadCase)===v);return `LF ${v} ${q.name}`;}).join(" + ")||"alle Lastfälle ausgeschlossen"}`,id);
    const idx=buildElementIndex(c.elements,bounds),a=elementInterp(idx,env.x,env.y),b=elementInterp(idx,env.x,env.y+S),cc=elementInterp(idx,env.x+L,env.y),d=elementInterp(idx,env.x+L,env.y+S);
    c.best={x:env.x,y:env.y,t:Math.abs(env.value),signedT:env.value,a:a.z,b:b.z,c:cc.z,e:d.z,cornerSources:[a,b,cc,d]};c.valid=validWindows;c.count=c.points.length;c.elementCount=c.elements.length;c.bounds=bounds;c.method="Exakte Lastfallhülle je Rasterlage + SOFiSTiK-QUAD4 bilinear isoparametrisch";c.skipped=c.elements.length?c.skipped:0;return c;
  };
  const pos=make(maxPos,"ENV+","Positive Verwindungshülle"),neg=make(minNeg,"ENV−","Negative Verwindungshülle");
  const cases=[pos,neg],governing=pos.best.t>=neg.best.t?pos:neg;
  // Independent node-wise envelope over the same admissible superposition rules.
  const nodeEnvelope=[];
  for(const [id,p0] of ref.nodes){
    const persistentSum=[...persistent].reduce((sum,caseId)=>sum+valid.find(c=>String(c.loadCase)===caseId).nodes.get(id).z,0);
    let min={value:persistentSum,selected:[...persistent]},max={value:persistentSum,selected:[...persistent]};
    for(const c of valid){const caseId=String(c.loadCase),v=c.nodes.get(id).z,g=membership.get(caseId);if(!g&&!persistent.has(caseId)){if(v<0){min.value+=v;min.selected.push(caseId);}if(v>0){max.value+=v;max.selected.push(caseId);}}}
    for(const [g,ids] of Object.entries(exclusive)){
      const fixed=ids.find(caseId=>persistent.has(caseId));
      if(fixed)continue;
      let lo={value:0,id:null},hi={value:0,id:null};for(const caseId of ids){const v=valid.find(c=>String(c.loadCase)===caseId).nodes.get(id).z;if(v<lo.value)lo={value:v,id:caseId};if(v>hi.value)hi={value:v,id:caseId};}
      if(lo.id){min.value+=lo.value;min.selected.push(lo.id);}if(hi.id){max.value+=hi.value;max.selected.push(hi.id);}
    }
    nodeEnvelope.push({id:String(id),x:p0.x,y:p0.y,z:p0.z,minUz:min.value,maxUz:max.value,minLoadCases:min.selected,maxLoadCases:max.selected});
  }
  return{cases,governingLoadCase:governing.loadCase,totalLoadCases:cases.length,sourceLoadCases:valid.map(c=>c.loadCase),elementCount:ref.elements.length,exclusiveGroups:exclusive,persistentLoadCases:[...persistent],checkedWindows:validWindows,nodeEnvelope};
}

onmessage=async event=>{try{
  const{nodeText,elementText,L,S,step,unit,groups,persistentLoadCases}=event.data||{};if(!(L>0&&S>0&&step>0))throw Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
  progress(1,"Einzellastfälle und Gruppenregeln werden gelesen …");const parsed=await parse(nodeText,elementText,unit);progress(8,`${parsed.cases.length} Einzellastfälle erkannt; gemeinsame QUAD-Tabelle wird verwendet …`);
  const data=await calcEnvelopes(parsed.cases,groups,persistentLoadCases,L,S,step);progress(98,"Maßgebende zulässige Superposition wird angezeigt …");postMessage({type:"result",data});
}catch(error){postMessage({type:"error",message:error?.message||String(error)});}};
