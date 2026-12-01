"use strict";

/**
 * SOFiSTiK-Auswertungen – Verwindung aus einem strukturierten uz-Raster.
 * X: Brückenlängsrichtung, Y: Querrichtung.
 */
class SofistikAuswertung {
  constructor() {
    this.$ = id => document.getElementById(id);
    this.$("sv-berechnen").addEventListener("click", () => this.berechnen());
    this.zeileninfo = document.createElement("p");
    this.zeileninfo.id = "sv-zeileninfo";
    this.zeileninfo.className = "sv-zeileninfo";
    this.zeileninfo.setAttribute("aria-live", "polite");
    this.zeileninfo.textContent = "Noch keine passenden Daten eingefügt.";
    this.$("sv-daten").insertAdjacentElement("afterend", this.zeileninfo);
    this.$("sv-daten").addEventListener("input", () => this.aktualisiereZeilenanzahl());
    const progress = document.createElement("div");
    progress.id = "sv-fortschritt";
    progress.className = "sv-fortschritt";
    progress.hidden = true;
    progress.innerHTML = `<div class="sv-fortschritt-zeile"><span id="sv-fortschritt-text">Berechnung wird vorbereitet …</span><strong id="sv-fortschritt-prozent">0 %</strong></div><div class="sv-fortschritt-bahn"><div id="sv-fortschritt-balken"></div></div>`;
    this.$("sv-status").insertAdjacentElement("afterend", progress);
    this.busy = false;
    this.$("sv-leeren").addEventListener("click", () => {
      if (this.busy) return;
      this.$("sv-daten").value = "";
      this.aktualisiereZeilenanzahl();
      this.$("sv-status").textContent = "Eingabe geleert.";
      this.$("sv-ergebnis").innerHTML = "";
      this.$("sv-dateninfo").innerHTML = "";
    });
  }

  zahl(s) {
    const n = Number(String(s).trim().replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  }

  aktualisiereZeilenanzahl() {
    const text = this.$("sv-daten").value.trim();
    if (!text) {
      this.zeileninfo.textContent = "Noch keine passenden Daten eingefügt.";
      this.zeileninfo.classList.remove("sv-zeileninfo-ok");
      return;
    }
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    let delimiter = "\t";
    if (!lines[0].includes("\t")) delimiter = lines[0].includes(";") ? ";" : null;
    const split = line => delimiter ? line.split(delimiter).map(v => v.trim()) : line.split(/\s+/);
    const norm = v => v.toLowerCase().replace(/[\[\]()]/g, "").replace(/ä/g,"a").replace(/ü/g,"u").replace(/−/g,"-");
    const header = split(lines[0]).map(norm);
    const find = tests => header.findIndex(h => tests.some(t => h === t || h.startsWith(t + " ") || h.includes(t)));
    let ix = delimiter ? find(["x"]) : -1;
    let iy = delimiter ? find(["y"]) : -1;
    let iz = delimiter ? find(["uz", "u-z", "u z", "verschiebung z", "wz"]) : -1;
    let start = 0;
    if (ix < 0 || iy < 0 || iz < 0) { ix=0; iy=1; iz=2; } else start=1;
    let valid = 0;
    for (let i=start; i<lines.length; i++) {
      const cells=split(lines[i]);
      if (cells.length > Math.max(ix,iy,iz) && [this.zahl(cells[ix]),this.zahl(cells[iy]),this.zahl(cells[iz])].every(Number.isFinite)) valid++;
    }
    if (valid) {
      this.zeileninfo.textContent = `${valid.toLocaleString("de-DE")} gültige Datenzeilen erkannt (${lines.length-start} Datenzeilen insgesamt).`;
      this.zeileninfo.classList.add("sv-zeileninfo-ok");
    } else {
      this.zeileninfo.textContent = "Noch keine gültigen Datenzeilen im erwarteten Format erkannt (X, Y, uz).";
      this.zeileninfo.classList.remove("sv-zeileninfo-ok");
    }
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
      {n:1,x:best.x,y:best.y,z:best.a,dx:-12,dy:24,anchor:'end'},
      {n:2,x:best.x,y:best.y+S,z:best.b,dx:-12,dy:-14,anchor:'end'},
      {n:3,x:best.x+L,y:best.y,z:best.c,dx:12,dy:24,anchor:'start'},
      {n:4,x:best.x+L,y:best.y+S,z:best.e,dx:12,dy:-14,anchor:'start'}
    ];
    // Eckpunkt-Informationen als außenliegende Callouts mit Führungslinie.
    // Die Karten werden außerhalb des Rechtecks angeordnet; ihre Positionen
    // werden zusätzlich innerhalb der Zeichenfläche gehalten.
    const labels=corners.map((c,i)=>{
      const x=X(c.x), y=Y(c.y), bw=178, bh=54, gap=18;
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
        <text x="${bx+27}" y="${by+17}" class="sv-callout-text">X ${fmt(c.x)} m</text>
        <text x="${bx+27}" y="${by+32}" class="sv-callout-text">Y ${fmt(c.y)} m</text>
        <text x="${bx+27}" y="${by+47}" class="sv-callout-text">uz ${fmt(c.z)} mm</text>
        <circle cx="${x}" cy="${y}" r="5.5" class="sv-eckpunkt-ring"/>`;
    }).join('');
    const pointRows=corners.map(c=>`<tr><th>Punkt ${c.n}</th><td>${fmt(c.x)} m</td><td>${fmt(c.y)} m</td><td>${fmt(c.z)} mm</td></tr>`).join('');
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
      <div class="sv-eckpunkt-tabelle"><strong>Koordinaten und Verformungen der Rechteck-Eckpunkte</strong><div class="sv-tabelle-scroll"><table><thead><tr><th>Punkt</th><th>X [m]</th><th>Y [m]</th><th>uz [mm]</th></tr></thead><tbody>${pointRows}</tbody></table></div></div></div>`;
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

  async berechnen() {
    if (this.busy) return;
    this.busy = true;
    const button=this.$("sv-berechnen"), clear=this.$("sv-leeren"), progress=this.$("sv-fortschritt");
    button.disabled=true; clear.disabled=true; progress.hidden=false;
    this.$("sv-ergebnis").innerHTML="";
    this.$("sv-status").textContent="Berechnung läuft …";
    this.setProgress(1,"Eingabedaten werden eingelesen …");
    await new Promise(resolve=>setTimeout(resolve,20));
    try {
      const d=await this.parse(), L=this.zahl(this.$("sv-laenge").value), S=this.zahl(this.$("sv-spur").value);
      const step=this.zahl(this.$("sv-schritt").value);
      if(!(L>0&&S>0&&step>0)) throw new Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
      const xmin=Math.min(...d.points.map(p=>p.x)), xmax=Math.max(...d.points.map(p=>p.x)), ymin=Math.min(...d.points.map(p=>p.y)), ymax=Math.max(...d.points.map(p=>p.y));
      if(xmax-xmin<L || ymax-ymin<S) throw new Error("Der Koordinatenbereich ist kleiner als das gewählte Rechteck.");
      d.triangles=await this.triangulate(d.points);
      if(!d.triangles.length) throw new Error("Die eingegebenen Punkte bilden keine zweidimensionale Fläche. Bitte weitere Koordinaten ergänzen.");
      this.setProgress(32,"Räumlichen Suchindex aufbauen …");
      await new Promise(resolve=>setTimeout(resolve,0));
      await this.buildSpatialIndex(d);
      const starts=(min,max,extent)=>{
        const end=max-extent, a=[];
        for(let v=min;v<end-1e-8;v+=step) a.push(v);
        a.push(end);
        return [...new Set(a.map(v=>Number(v.toFixed(9))))];
      };
      const xx=starts(xmin,xmax,L), yy=starts(ymin,ymax,S), total=xx.length*yy.length;
      let best=null, valid=0, done=0;
      for(let block=0; block<total; block+=50) {
        const end=Math.min(block+50,total);
        for(let k=block;k<end;k++) {
          const x=xx[Math.floor(k/yy.length)], y=yy[k%yy.length];
          const a=this.interp(d,x,y), b=this.interp(d,x,y+S);
          const c=this.interp(d,x+L,y), e=this.interp(d,x+L,y+S);
          if([a,b,c,e].every(Number.isFinite)) {
            const t=Math.abs((e-c)-(b-a)); valid++;
            if(!best || t>best.t) best={x,y,t,a,b,c,e};
          }
          done++;
        }
        this.setProgress(35+60*done/total,`Untersuche Rechtecklagen in 50er-Blöcken (${done.toLocaleString("de-DE")} / ${total.toLocaleString("de-DE")}) …`);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(!best) throw new Error("Für die Rechteck-Eckpunkte konnten keine Werte interpoliert werden.");
      this.setProgress(96,"Berechnung abgeschlossen – Ergebnis wird angezeigt …");
      this.$("sv-status").innerHTML=`<span class="ok">Berechnung abgeschlossen.</span> ${d.count} Datenpunkte, ${valid.toLocaleString("de-DE")} Rechtecklagen untersucht. Die Grafik wird anschließend aufgebaut.`;
      this.$("sv-ergebnis").innerHTML=`
        <div class="kennwerte"><div style="font-size:1.05rem;font-weight:700">Größte Verwindung: ${best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} mm</div>
        <p>Rechteck: ${L} m × ${S} m · Startpunkt X = ${best.x.toLocaleString("de-DE")} m, Y = ${best.y.toLocaleString("de-DE")} m</p></div>
        <table><thead><tr><th>Eckpunkt</th><th>X [m]</th><th>Y [m]</th><th>uz [mm]</th></tr></thead><tbody>
        <tr><td>1</td><td>${best.x}</td><td>${best.y}</td><td>${best.a.toFixed(3)}</td></tr>
        <tr><td>2</td><td>${best.x}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.b.toFixed(3)}</td></tr>
        <tr><td>3</td><td>${(best.x+L).toFixed(3)}</td><td>${best.y}</td><td>${best.c.toFixed(3)}</td></tr>
        <tr><td>4</td><td>${(best.x+L).toFixed(3)}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.e.toFixed(3)}</td></tr></tbody></table>
        <p class="hinweis">t = |(${best.e.toFixed(3)} − ${best.c.toFixed(3)}) − (${best.b.toFixed(3)} − ${best.a.toFixed(3)})| mm</p>
        <div class="sv-grafik-ladehinweis" aria-live="polite">Maximale Verwindung ist berechnet. Die grafische Darstellung wird jetzt separat aufgebaut …</div>`;
      // Das Ergebnis zuerst tatsächlich zeichnen lassen, bevor die aufwendige Grafik startet.
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const grafik=document.createElement("div");
      grafik.innerHTML=this.zeichnung(d,best,L,S);
      const ladehinweis=this.$("sv-ergebnis").querySelector(".sv-grafik-ladehinweis");
      if(ladehinweis) ladehinweis.replaceWith(grafik.firstElementChild);
      await this.zeichneStuetzpunkte(d.points);
      this.aktiviereGrafik();
      this.$("sv-dateninfo").textContent=`${d.count} gültige Punkte · ${d.points.length} Stützpunkte (unregelmäßiges Netz) · X: ${xmin} bis ${xmax} m · Y: ${ymin} bis ${ymax} m.`;
      this.setProgress(100,"Fertig.");
    } catch(e) {
      this.$("sv-status").innerHTML=`<span class="fehler">${e.message}</span>`;
      this.$("sv-ergebnis").innerHTML="";
      this.setProgress(100,"Berechnung mit Fehler beendet.");
    } finally {
      this.busy=false; button.disabled=false; clear.disabled=false;
      // Balken kurz sichtbar lassen, damit 100 % wahrgenommen werden; danach ausblenden.
      setTimeout(()=>{ if(!this.busy) progress.hidden=true; },1800);
    }
  }
}
window.addEventListener("DOMContentLoaded",()=>new SofistikAuswertung());
