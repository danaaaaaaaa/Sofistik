"use strict";

/**
 * SOFiSTiK-Auswertungen – Verwindung aus einem strukturierten uz-Raster.
 * X: Brückenlängsrichtung, Y: Querrichtung.
 */
class SofistikAuswertung {
  constructor() {
    this.$ = id => document.getElementById(id);
    this.$("sv-berechnen").addEventListener("click", () => this.berechnen());
    this.$("sv-knotendaten").addEventListener("input", () => this.aktualisiereZeilenanzahl());
    this.$("sv-elementdaten").addEventListener("input", () => this.aktualisiereZeilenanzahl());
    this.$("sv-ergebnis").addEventListener("change", e => { if (e.target?.id === "sv-lastfall-auswahl") this.zeigeLastfall(e.target.value); });
    this.$("sv-beispiel").addEventListener("click", () => this.ladeBeispiel());
    this.lastfallErgebnisse = null;
    this.lastfallParameter = null;
    const progress = document.createElement("div");
    progress.id = "sv-fortschritt";
    progress.className = "sv-fortschritt";
    progress.hidden = true;
    progress.innerHTML = `<div class="sv-fortschritt-zeile"><span id="sv-fortschritt-text">Berechnung wird vorbereitet …</span><strong id="sv-fortschritt-prozent">0 %</strong></div><div class="sv-fortschritt-bahn"><div id="sv-fortschritt-balken"></div></div>`;
    this.$("sv-status").insertAdjacentElement("afterend", progress);
    this.busy = false;
    this.$("sv-leeren").addEventListener("click", () => {
      if (this.busy) return;
      this.$("sv-knotendaten").value = "";
      this.$("sv-elementdaten").value = "";
      this.aktualisiereZeilenanzahl();
      this.$("sv-status").textContent = "Eingaben geleert.";
      this.$("sv-ergebnis").innerHTML = "";
      this.$("sv-dateninfo").innerHTML = "";
      this.lastfallErgebnisse = null;
      this.lastfallParameter = null;
    });
    this.aktualisiereZeilenanzahl();

  }

  zahl(s) {
    const n = Number(String(s).trim().replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  }

  zeilenZaehlen(text, kind) {
    const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const norm=x=>x.toLowerCase().replace(/[\[\]()]/g,"").replace(/ä/g,"a").replace(/ü/g,"u");
    const headerCells=line=>line.split(/[;\t]+/).length>1?line.split(/[;\t]+/).map(x=>x.trim()).filter(x=>!/^\[[^\]]+\]$/.test(x)).map(x=>x.replace(/\s*\[[^\]]+\]\s*/g,"").trim()).filter(Boolean):line.split(/\s+/).filter(x=>!/^\[[^\]]+\]$/.test(x));
    let header=false,count=0,loadCases=new Set();
    for(const line of lines){
      const split=line.split(/[;\t]+/).length>1?line.split(/[;\t]+/).map(x=>x.trim()):line.split(/\s+/);
      const h=headerCells(line).map(norm);
      const isHead=kind==="nodes" ? h.includes("knot")&&h.includes("lf")&&h.includes("lf-name")&&h.includes("x")&&h.includes("y")&&h.some(v=>v==="uz"||v==="u-z") : h.includes("quad")&&[1,2,3,4].every(n=>h.includes(`knot${n}`));
      if(isHead){header=true;continue;}
      if(!header||split.some(v=>v==="-"))continue;
      if(kind==="nodes"){
        if(split.length<7)continue;
        const tail=split.slice(-5).map(v=>Number(v.replace(",",".")));
        if(tail.every(Number.isFinite)){count++;loadCases.add(split[0]);}
      } else {
        const vals=split.map(v=>Number(v.replace(",",".")));
        if(vals.length>=5&&vals.every(Number.isFinite))count++;
      }
    }
    return kind==="nodes"?{count,loadCases:loadCases.size}:{count,loadCases:0};
  }

  aktualisiereZeilenanzahl() {
    const n=this.zeilenZaehlen(this.$("sv-knotendaten").value,"nodes");
    const e=this.zeilenZaehlen(this.$("sv-elementdaten").value,"elements");
    const ni=this.$("sv-knoteninfo"),ei=this.$("sv-elementinfo");
    ni.textContent=n.count?`${n.count.toLocaleString("de-DE")} Knotendatensätze in ${n.loadCases} Lastfall/Lastfällen erkannt.`:"Noch keine Mehrlastfall-Knotendaten erkannt.";
    ei.textContent=e.count?`${e.count.toLocaleString("de-DE")} gemeinsame QUAD-Elemente (für alle Lastfälle).`:"Noch keine QUAD-Elemente erkannt.";
    ni.classList.toggle("sv-zeileninfo-ok",n.count>0);ei.classList.toggle("sv-zeileninfo-ok",e.count>0);
  }

  ladeBeispiel() {
    this.$("sv-knotendaten").value = `LF LF-Name KNOT X [m] Y [m] Z [m] u-Z [mm]
101 GZG-1 101 0.000 0.000 5.400 0.000
101 GZG-1 102 0.000 1.435 5.400 1.000
101 GZG-1 103 3.000 1.435 5.400 2.000
101 GZG-1 104 3.000 0.000 5.400 0.000
102 GZG-2 101 0.000 0.000 5.400 0.000
102 GZG-2 102 0.000 1.435 5.400 2.000
102 GZG-2 103 3.000 1.435 5.400 2.000
102 GZG-2 104 3.000 0.000 0.000 0.000`;
    this.$("sv-elementdaten").value = `QUAD Knot1 Knot2 Knot3 Knot4
5001 101 104 103 102`;
    this.aktualisiereZeilenanzahl();
    this.$("sv-status").textContent = "Beispiel mit zwei Lastfällen geladen. Die Knotenwerte werden automatisch nach LF gruppiert.";
  }

  async parse() {
    const text = this.$("sv-daten").value.trim();
    if (!text) throw new Error("Bitte zuerst eine Verformungstabelle einfügen.");
    const zeilen = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    // SOFiSTiK-Tabellen sind häufig mit variablen Leerzeichen formatiert.
    // Tabulatoren/Semikolon bleiben bevorzugte Trenner; sonst Whitespace.
    let delimiter = "\t";
    if (!zeilen[0].includes("\t")) delimiter = zeilen[0].includes(";") ? ";" : null;
    const split = line => delimiter ? line.split(delimiter).map(x => x.trim()) : line.split(/\s+/);
    const norm = s => s.toLowerCase().replace(/[\[\]()]/g, "").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
    const header = split(zeilen[0]).map(norm);
    const find = tests => header.findIndex(h => tests.some(t => h === t || h.startsWith(t+" ") || h.includes(t)));
    let ix = delimiter ? find(["x"]) : -1;
    let iy = delimiter ? find(["y"]) : -1;
    let iz = delimiter ? find(["uz","u-z","u z","verschiebung z","wz"]) : -1;
    let start = 0;
    if (ix < 0 || iy < 0 || iz < 0) { ix=0; iy=1; iz=2; }
    else start = 1;
    const punkte = [];
    const faktor=this.$("sv-einheit").value==="m"?1000:1;
    for (let block=start; block<zeilen.length; block+=50) {
      const ende=Math.min(block+50,zeilen.length);
      for (let i=block; i<ende; i++) {
        const c=split(zeilen[i]);
        if (c.length < Math.max(ix,iy,iz)+1) continue;
        const x=this.zahl(c[ix]), y=this.zahl(c[iy]), raw=this.zahl(c[iz]);
        if ([x,y,raw].every(Number.isFinite)) punkte.push({x,y,z:raw*faktor});
      }
      this.setProgress(2+3*ende/zeilen.length,`Lese Verschiebungswerte (${ende.toLocaleString("de-DE")} / ${zeilen.length}) …`);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if (punkte.length < 3) throw new Error("Es wurden weniger als drei gültige Datenpunkte erkannt. Bitte Spalten X, Y und uz prüfen.");
    // Doppelte Koordinaten verhindern eine eindeutige Interpolation.
    const unique = new Map();
    for (const p of punkte) {
      const key = `${p.x}|${p.y}`;
      if (unique.has(key)) throw new Error(`Doppelte Koordinate gefunden: X=${p.x}, Y=${p.y}.`);
      unique.set(key,p);
    }
    const pts=[...unique.values()];
    const xs=[...new Set(pts.map(p=>p.x))].sort((a,b)=>a-b);
    const ys=[...new Set(pts.map(p=>p.y))].sort((a,b)=>a-b);
    if(xs.length<2 || ys.length<2) throw new Error("Es werden mindestens zwei X- und zwei Y-Koordinaten benötigt.");
    return {xs,ys,points:pts,count:pts.length};
  }

  async triangulate(points) {
    // Bowyer-Watson-Delaunay-Triangulation für unregelmäßig verteilte SOFiSTiK-Knoten.
    const pts=points.map(p=>({x:p.x,y:p.y,z:p.z}));
    const minX=Math.min(...pts.map(p=>p.x)), maxX=Math.max(...pts.map(p=>p.x));
    const minY=Math.min(...pts.map(p=>p.y)), maxY=Math.max(...pts.map(p=>p.y));
    const d=Math.max(maxX-minX,maxY-minY) || 1, cx=(minX+maxX)/2, cy=(minY+maxY)/2;
    const n=pts.length;
    pts.push({x:cx-20*d,y:cy-10*d,z:0},{x:cx,y:cy+20*d,z:0},{x:cx+20*d,y:cy-10*d,z:0});
    let tris=[[n,n+1,n+2]];
    const circum=(a,b,c)=>{
      const A=b.x-a.x,B=b.y-a.y,C=c.x-a.x,D=c.y-a.y;
      const E=A*(a.x+b.x)+B*(a.y+b.y), F=C*(a.x+c.x)+D*(a.y+c.y);
      const den=2*(A*(c.y-a.y)-B*(c.x-a.x));
      if(Math.abs(den)<1e-12) return null;
      const x=( (c.y-b.y)*E-(b.y-a.y)*F )/den;
      const y=( (b.x-a.x)*F-(c.x-b.x)*E )/den;
      return {x,y,r2:(x-a.x)**2+(y-a.y)**2};
    };
    for(let pi=0;pi<n;pi++) {
      const p=pts[pi], bad=[];
      for(let ti=0;ti<tris.length;ti++) {
        const t=tris[ti], cc=circum(pts[t[0]],pts[t[1]],pts[t[2]]);
        if(cc && (p.x-cc.x)**2+(p.y-cc.y)**2 <= cc.r2+1e-8) bad.push(ti);
      }
      const edges=[];
      for(const ti of bad) {
        const t=tris[ti];
        for(const e of [[t[0],t[1]],[t[1],t[2]],[t[2],t[0]]]) {
          const rev=edges.findIndex(q=>q[0]===e[1]&&q[1]===e[0]);
          if(rev>=0) edges.splice(rev,1); else edges.push(e);
        }
      }
      tris=tris.filter((_,i)=>!bad.includes(i));
      for(const e of edges) tris.push([e[0],e[1],pi]);
      // Browser regelmäßig freigeben, damit die Seite auch bei großen SOFiSTiK-Tabellen reagiert.
      if ((pi + 1) % 50 === 0 || pi === n - 1) {
        this.setProgress(5 + 25 * (pi + 1) / n, `Trianguliere Stützpunkte in 50er-Blöcken (${pi + 1} / ${n}) …`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    return tris.filter(t=>t.every(i=>i<n)).map(t=>t.map(i=>pts[i]));
  }

  async buildSpatialIndex(d) {
    const xs=d.points.map(p=>p.x), ys=d.points.map(p=>p.y);
    const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
    const nx=48, ny=48, dx=Math.max(maxX-minX,1e-12), dy=Math.max(maxY-minY,1e-12);
    const bins=Array.from({length:nx*ny},()=>[]);
    const cellX=x=>Math.max(0,Math.min(nx-1,Math.floor((x-minX)/dx*nx)));
    const cellY=y=>Math.max(0,Math.min(ny-1,Math.floor((y-minY)/dy*ny)));
    const triangles=[];
    for (let start=0; start<d.triangles.length; start+=50) {
      const end=Math.min(start+50,d.triangles.length);
      for (let k=start; k<end; k++) {
        const raw=d.triangles[k];
        const [a,b,c]=raw, den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
        if (Math.abs(den)<1e-12) continue;
        const tri={a,b,c,den,minX:Math.min(a.x,b.x,c.x),maxX:Math.max(a.x,b.x,c.x),minY:Math.min(a.y,b.y,c.y),maxY:Math.max(a.y,b.y,c.y)};
        const i0=cellX(tri.minX), i1=cellX(tri.maxX), j0=cellY(tri.minY), j1=cellY(tri.maxY);
        for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++) bins[j*nx+i].push(tri);
        triangles.push(tri);
      }
      this.setProgress(30+5*end/d.triangles.length,`Baue Suchindex (${end.toLocaleString("de-DE")} / ${d.triangles.length.toLocaleString("de-DE")}) …`);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    d.index={bins,nx,ny,minX,maxX,minY,maxY,dx,dy,cellX,cellY,triangles};
  }

  interp(d,x,y) {
    const idx=d.index;
    if(x<idx.minX-1e-8||x>idx.maxX+1e-8||y<idx.minY-1e-8||y>idx.maxY+1e-8) return NaN;
    const candidates=idx.bins[idx.cellY(y)*idx.nx+idx.cellX(x)];
    const eps=1e-8;
    for(const tri of candidates) {
      if(x<tri.minX-eps||x>tri.maxX+eps||y<tri.minY-eps||y>tri.maxY+eps) continue;
      const {a,b,c,den}=tri;
      const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den;
      const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den;
      const w=1-u-v;
      if(u>=-eps&&v>=-eps&&w>=-eps) return u*a.z+v*b.z+w*c.z;
    }
    return NaN;
  }

  setProgress(percent, message) {
    const p=Math.max(0,Math.min(100,percent));
    const bar=this.$("sv-fortschritt-balken"), label=this.$("sv-fortschritt-prozent"), text=this.$("sv-fortschritt-text");
    if(bar) bar.style.width=`${p}%`;
    if(label) label.textContent=`${Math.round(p)} %`;
    if(text) text.textContent=message;
  }

  konvexeHuelle(points) {
    const p=[...points].sort((a,b)=>a.x-b.x || a.y-b.y);
    const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
    const lower=[], upper=[];
    for(const q of p){ while(lower.length>=2 && cross(lower[lower.length-2],lower[lower.length-1],q)<=1e-10) lower.pop(); lower.push(q); }
    for(let i=p.length-1;i>=0;i--){ const q=p[i]; while(upper.length>=2 && cross(upper[upper.length-2],upper[upper.length-1],q)<=1e-10) upper.pop(); upper.push(q); }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  quelleText(source) {
    if(source?.nodeId!=null) return `Knoten ${source.nodeId}`;
    if(source) return `QUAD ${source.elementId}; interpoliert aus Knoten ${source.nodeIds.join(", ")}`;
    return "Herkunft unbekannt";
  }

  zeichnung(d,best,L,S) {
    const hull=this.konvexeHuelle(d.points);
    const minX=Math.min(...hull.map(p=>p.x)), maxX=Math.max(...hull.map(p=>p.x));
    const minY=Math.min(...hull.map(p=>p.y)), maxY=Math.max(...hull.map(p=>p.y));
    const W=920,H=570,pad=115;
    const scale=Math.min((W-2*pad)/Math.max(maxX-minX,1e-9),(H-2*pad)/Math.max(maxY-minY,1e-9));
    const ox=(W-(maxX-minX)*scale)/2, oy=(H-(maxY-minY)*scale)/2;
    const X=x=>ox+(x-minX)*scale, Y=y=>H-(oy+(y-minY)*scale);
    const fmt=n=>Number(n).toLocaleString('de-DE',{minimumFractionDigits:3,maximumFractionDigits:3});
    const poly=hull.map(p=>`${X(p.x).toFixed(2)},${Y(p.y).toFixed(2)}`).join(' ');
    const corners=[
      {n:1,x:best.x,y:best.y,z:best.a,source:best.cornerSources?.[0]},
      {n:2,x:best.x,y:best.y+S,z:best.b,source:best.cornerSources?.[1]},
      {n:3,x:best.x+L,y:best.y,z:best.c,source:best.cornerSources?.[2]},
      {n:4,x:best.x+L,y:best.y+S,z:best.e,source:best.cornerSources?.[3]}
    ];
    const sourceLines=source=>source?.nodeId!=null
      ? [`Knoten ${source.nodeId}`, '']
      : source ? [`QUAD ${source.elementId} · interpoliert`, `Knoten ${source.nodeIds.join(', ')}`] : ['Herkunft unbekannt', ''];
    // Eckpunkt-Informationen als außenliegende Callouts mit Führungslinie.
    // Die Karten werden außerhalb des Rechtecks angeordnet; ihre Positionen
    // werden zusätzlich innerhalb der Zeichenfläche gehalten.
    const labels=corners.map((c,i)=>{
      const x=X(c.x), y=Y(c.y), bw=250, bh=82, gap=18;
      const [sourceLine1,sourceLine2]=sourceLines(c.source);
      const right=(i===2 || i===3), below=(i===0 || i===2);
      let bx=right ? x+gap : x-gap-bw;
      let by=below ? y+gap : y-gap-bh;
      bx=Math.max(8,Math.min(W-bw-8,bx));
      by=Math.max(8,Math.min(H-bh-8,by));
      const tx=right ? bx : bx+bw, ty=below ? by : by+bh;
      const lineEndX=Math.max(bx,Math.min(bx+bw,x));
      const lineEndY=Math.max(by,Math.min(by+bh,y));
      return `<path d="M ${x} ${y} L ${lineEndX} ${lineEndY}" class="sv-callout-linie"/>
        <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" class="sv-callout-box"/>
        <circle cx="${bx+13}" cy="${by+15}" r="9" class="sv-eckpunkt"/><text x="${bx+13}" y="${by+19}" text-anchor="middle" class="sv-punktnummer">${c.n}</text>
        <text x="${bx+27}" y="${by+17}" class="sv-callout-text">X ${fmt(c.x)} m · Y ${fmt(c.y)} m</text>
        <text x="${bx+27}" y="${by+34}" class="sv-callout-text">uz ${fmt(c.z)} mm</text>
        <text x="${bx+27}" y="${by+52}" class="sv-callout-herkunft">${sourceLine1}</text>
        ${sourceLine2 ? `<text x="${bx+27}" y="${by+68}" class="sv-callout-herkunft">${sourceLine2}</text>` : ''}
        <circle cx="${x}" cy="${y}" r="5.5" class="sv-eckpunkt-ring"/>`;
    }).join('');
    const pointRows=corners.map(c=>`<tr><th>Punkt ${c.n}</th><td>${fmt(c.x)} m</td><td>${fmt(c.y)} m</td><td>${fmt(c.z)} mm</td><td>${this.quelleText(c.source)}</td></tr>`).join('');
    return `<div class="sv-grafik-wrap"><div class="sv-grafik-kopf"><strong>Lage des Rechtecks mit maximaler Verwindung</strong><span>Zoomen: Mausrad / Pinch · Verschieben: Ziehen · Fenstergröße: an der Ecke ziehen</span></div>
      <div class="sv-grafik-toolbar"><button type="button" class="sv-zoom-reset">Ansicht zurücksetzen</button><span>Die Nummern 1–4 markieren die Eckpunkte.</span></div>
      <svg class="sv-grafik" viewBox="0 0 ${W} ${H}" role="img" aria-label="Interaktive Koordinatenumrandung mit markiertem Rechteck der maximalen Verwindung">
        <defs><pattern id="sv-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" class="sv-gridlinie" fill="none"/></pattern></defs>
        <rect x="0" y="0" width="${W}" height="${H}" fill="url(#sv-grid)"/>
        <polygon points="${poly}" class="sv-kontur"/>
        <g class="sv-stuetzpunkte"></g>
        <polygon points="${X(best.x)},${Y(best.y)} ${X(best.x)},${Y(best.y+S)} ${X(best.x+L)},${Y(best.y+S)} ${X(best.x+L)},${Y(best.y)}" class="sv-max-rechteck"/>
        ${labels}
        <text x="${W-18}" y="${H-18}" text-anchor="end" class="sv-achsentext">X [m] →</text>
        <text x="18" y="24" class="sv-achsentext">Y [m] ↑</text>
      </svg><div class="sv-legende"><span><i class="sv-legende-kontur"></i> Äußere Koordinatenumrandung</span><span><i class="sv-legende-rechteck"></i> Rechteck mit größter Verwindung</span><span><i class="sv-legende-punkt"></i> SOFiSTiK-Stützpunkte</span></div>
      <div class="sv-eckpunkt-tabelle"><strong>Koordinaten und Verformungen der Rechteck-Eckpunkte</strong><div class="sv-tabelle-scroll"><table><thead><tr><th>Punkt</th><th>X [m]</th><th>Y [m]</th><th>uz [mm]</th><th>Knotenherkunft</th></tr></thead><tbody>${pointRows}</tbody></table></div></div></div>`;
  }

  async zeichneStuetzpunkte(points) {
    const svg=this.$("sv-ergebnis").querySelector(".sv-grafik");
    const group=svg && svg.querySelector(".sv-stuetzpunkte");
    if(!group) return;
    const hull=this.konvexeHuelle(points);
    const minX=Math.min(...hull.map(p=>p.x)), maxX=Math.max(...hull.map(p=>p.x));
    const minY=Math.min(...hull.map(p=>p.y)), maxY=Math.max(...hull.map(p=>p.y));
    const W=920,H=570,pad=115;
    const scale=Math.min((W-2*pad)/Math.max(maxX-minX,1e-9),(H-2*pad)/Math.max(maxY-minY,1e-9));
    const ox=(W-(maxX-minX)*scale)/2, oy=(H-(maxY-minY)*scale)/2;
    const X=x=>ox+(x-minX)*scale, Y=y=>H-(oy+(y-minY)*scale);
    const ns="http://www.w3.org/2000/svg";
    const chunk=100;
    for(let start=0;start<points.length;start+=chunk) {
      const frag=document.createDocumentFragment();
      for(let i=start;i<Math.min(start+chunk,points.length);i++) {
        const p=points[i], circle=document.createElementNS(ns,"circle");
        circle.setAttribute("cx",X(p.x)); circle.setAttribute("cy",Y(p.y));
        circle.setAttribute("r","2.4"); circle.setAttribute("class","sv-stuetzpunkt");
        const title=document.createElementNS(ns,"title");
        title.textContent=`X=${p.x} m, Y=${p.y} m, uz=${p.z} mm`;
        circle.appendChild(title); frag.appendChild(circle);
      }
      group.appendChild(frag);
      this.setProgress(95+4*Math.min(start+chunk,points.length)/points.length,`Grafik: Stützpunkte ${Math.min(start+chunk,points.length).toLocaleString("de-DE")} / ${points.length.toLocaleString("de-DE")} …`);
      await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
    }
  }

  aktiviereGrafik() {
    const svg=this.$("sv-ergebnis").querySelector(".sv-grafik");
    const wrap=this.$("sv-ergebnis").querySelector(".sv-grafik-wrap");
    if(!svg || !wrap) return;
    const initial={x:0,y:0,w:920,h:570}; let view={...initial}, drag=null;
    const apply=()=>svg.setAttribute("viewBox",`${view.x} ${view.y} ${view.w} ${view.h}`);
    svg.addEventListener("wheel",e=>{
      e.preventDefault(); const r=svg.getBoundingClientRect();
      const px=(e.clientX-r.left)/r.width, py=(e.clientY-r.top)/r.height;
      const factor=e.deltaY<0?.85:1.18, nw=Math.max(80,Math.min(initial.w*5,view.w*factor)), nh=view.h*nw/view.w;
      const ax=view.x+px*view.w, ay=view.y+py*view.h;
      view={x:ax-px*nw,y:ay-py*nh,w:nw,h:nh}; apply();
    },{passive:false});
    svg.addEventListener("pointerdown",e=>{if(e.button!==0)return; drag={x:e.clientX,y:e.clientY,view:{...view}}; svg.setPointerCapture(e.pointerId); svg.classList.add("sv-ziehend");});
    svg.addEventListener("pointermove",e=>{if(!drag)return; const r=svg.getBoundingClientRect(); view.x=drag.view.x-(e.clientX-drag.x)*drag.view.w/r.width; view.y=drag.view.y-(e.clientY-drag.y)*drag.view.h/r.height; apply();});
    const stop=()=>{drag=null;svg.classList.remove("sv-ziehend");};
    svg.addEventListener("pointerup",stop); svg.addEventListener("pointercancel",stop);
    wrap.querySelector(".sv-zoom-reset").addEventListener("click",()=>{view={...initial};apply();});
  }

  esc(value) { const d=document.createElement("div"); d.textContent=String(value??""); return d.innerHTML; }

  zeigeLastfall(loadCase) {
    const c=this.lastfallErgebnisse?.find(x=>String(x.loadCase)===String(loadCase));
    if(c?.best) this.renderLastfall(c);
  }

  async renderLastfall(c) {
    if(!c?.best||!this.lastfallParameter)return;
    const {L,S}=this.lastfallParameter,{best,points,count,elementCount,skipped,xmin,xmax,ymin,ymax,method}=c;
    const detail=this.$("sv-lastfall-detail"); if(!detail)return;
    detail.innerHTML=`<div class="kennwerte"><div style="font-size:1.05rem;font-weight:700">LF ${this.esc(c.loadCase)} – ${this.esc(c.name)} · größte Verwindung: ${best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} mm</div><p>Rechteck: ${L} m × ${S} m · Startpunkt X = ${best.x.toLocaleString("de-DE")} m, Y = ${best.y.toLocaleString("de-DE")} m</p></div><table><thead><tr><th>Eckpunkt</th><th>X [m]</th><th>Y [m]</th><th>uz [mm]</th><th>Knotenherkunft</th></tr></thead><tbody><tr><td>1</td><td>${best.x}</td><td>${best.y}</td><td>${best.a.toFixed(3)}</td><td>${this.quelleText(best.cornerSources?.[0])}</td></tr><tr><td>2</td><td>${best.x}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.b.toFixed(3)}</td><td>${this.quelleText(best.cornerSources?.[1])}</td></tr><tr><td>3</td><td>${(best.x+L).toFixed(3)}</td><td>${best.y}</td><td>${best.c.toFixed(3)}</td><td>${this.quelleText(best.cornerSources?.[2])}</td></tr><tr><td>4</td><td>${(best.x+L).toFixed(3)}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.e.toFixed(3)}</td><td>${this.quelleText(best.cornerSources?.[3])}</td></tr></tbody></table><p class="hinweis">t = |(${best.e.toFixed(3)} − ${best.c.toFixed(3)}) − (${best.b.toFixed(3)} − ${best.a.toFixed(3)})| mm · ${this.esc(method)}</p><div class="sv-grafik-ladehinweis" aria-live="polite">Grafik für diesen Lastfall wird aufgebaut …</div>`;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const grafik=document.createElement("div"); grafik.innerHTML=this.zeichnung({points},best,L,S);
    const hint=detail.querySelector(".sv-grafik-ladehinweis"); if(hint)hint.replaceWith(grafik.firstElementChild);
    await this.zeichneStuetzpunkte(points);
    this.aktiviereGrafik();
  }

  async berechnen() {
    if (this.busy) return;
    this.busy = true;
    const button=this.$("sv-berechnen"), clear=this.$("sv-leeren"), progress=this.$("sv-fortschritt");
    button.disabled=true; clear.disabled=true; progress.hidden=false;
    this.$("sv-ergebnis").innerHTML="";
    this.$("sv-status").textContent="Berechnung wird im Hintergrund gestartet …";
    this.setProgress(1,"Daten werden an den Berechnungsprozess übergeben …");

    let worker;
    try {
      const nodeText=this.$("sv-knotendaten").value;
      const elementText=this.$("sv-elementdaten").value;
      const L=this.zahl(this.$("sv-laenge").value);
      const S=this.zahl(this.$("sv-spur").value);
      const step=this.zahl(this.$("sv-schritt").value);
      const unit=this.$("sv-einheit").value;
      if(!(L>0&&S>0&&step>0)) throw new Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");

      worker=new Worker(new URL("sofistik-worker.js", document.currentScript?.src || location.href));
      const result=await new Promise((resolve,reject)=>{
        worker.onmessage=(event)=>{
          const msg=event.data || {};
          if(msg.type==="progress") this.setProgress(msg.percent,msg.message);
          else if(msg.type==="result") resolve(msg.data);
          else if(msg.type==="error") reject(new Error(msg.message || "Unbekannter Fehler im Berechnungsprozess."));
        };
        worker.onerror=(event)=>reject(new Error("Der Hintergrund-Berechnungsprozess ist abgebrochen. Bitte Eingabedaten und Browserkonsole prüfen."));
        worker.postMessage({nodeText,elementText,L,S,step,unit});
      });
      this.lastfallErgebnisse=result.cases||[];
      this.lastfallParameter={L,S};
      const validCases=this.lastfallErgebnisse.filter(c=>c.best);
      const governing=this.lastfallErgebnisse.find(c=>String(c.loadCase)===String(result.governingLoadCase));
      const rows=this.lastfallErgebnisse.map(c=>`<tr class="${c.best&&governing===c?"sv-lastfall-massgebend":""}"><td>${this.esc(c.loadCase)}</td><td>${this.esc(c.name)}</td><td>${c.best?c.best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3}):"—"}</td><td>${c.best?`${c.best.x.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} / ${c.best.y.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})}`:"—"}</td><td>${c.error?this.esc(c.error):`${c.valid.toLocaleString("de-DE")} Lagen`}</td></tr>`).join("");
      this.setProgress(96,"Lastfallübersicht wird angezeigt …");
      this.$("sv-status").innerHTML=governing?`<span class="ok">${this.lastfallErgebnisse.length} Lastfall/Lastfälle berechnet.</span> Maßgebend: LF ${this.esc(governing.loadCase)} – ${this.esc(governing.name)} mit <strong>${governing.best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} mm</strong>.`:`<span class="fehler">Keine erfolgreichen Lastfallberechnungen.</span>`;
      this.$("sv-ergebnis").innerHTML=`<section class="sv-lastfall-uebersicht"><h3>Lastfallvergleich</h3><div class="sv-tabelle-scroll"><table><thead><tr><th>LF</th><th>LF-Name</th><th>Größte Verwindung [mm]</th><th>Start X / Y [m]</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></section><label class="sv-lastfall-waehler"><span>Einzelergebnis anzeigen</span><select id="sv-lastfall-auswahl">${validCases.map(c=>`<option value="${this.esc(String(c.loadCase))}" ${String(c.loadCase)===String(result.governingLoadCase)?"selected":""}>LF ${this.esc(c.loadCase)} – ${this.esc(c.name)} · ${c.best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} mm</option>`).join("")}</select></label><div id="sv-lastfall-detail"></div>`;
      if(governing) await this.renderLastfall(governing);
      this.$("sv-dateninfo").textContent=`${this.lastfallErgebnisse.length} Lastfälle ausgewertet · ${result.elementCount.toLocaleString("de-DE")} gemeinsame QUAD-Elemente · Knotendaten pro Lastfall unabhängig zugeordnet.`;
      this.setProgress(100,"Fertig.");
    } catch(e) {
      this.$("sv-status").innerHTML=`<span class="fehler">${e.message}</span>`;
      this.$("sv-ergebnis").innerHTML="";
      this.setProgress(100,"Berechnung mit Fehler beendet.");
    } finally {
      if(worker) worker.terminate();
      this.busy=false; button.disabled=false; clear.disabled=false;
      setTimeout(()=>{ if(!this.busy) progress.hidden=true; },1800);
    }
  }
}
window.addEventListener("DOMContentLoaded",()=>new SofistikAuswertung());
