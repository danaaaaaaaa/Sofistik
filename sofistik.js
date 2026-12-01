"use strict";

/**
 * SOFiSTiK-Auswertungen – Verwindung aus einem strukturierten uz-Raster.
 * X: Brückenlängsrichtung, Y: Querrichtung.
 */
class SofistikAuswertung {
  constructor() {
    this.$ = id => document.getElementById(id);
    this.$("sv-berechnen").addEventListener("click", () => this.berechnen());
    this.$("sv-leeren").addEventListener("click", () => {
      this.$("sv-daten").value = "";
      this.$("sv-status").textContent = "Eingabe geleert.";
      this.$("sv-ergebnis").innerHTML = "";
      this.$("sv-dateninfo").innerHTML = "";
    });
  }

  zahl(s) {
    const n = Number(String(s).trim().replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  }

  parse() {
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
    for (let i=start; i<zeilen.length; i++) {
      const c=split(zeilen[i]);
      if (c.length < Math.max(ix,iy,iz)+1) continue;
      const x=this.zahl(c[ix]), y=this.zahl(c[iy]), raw=this.zahl(c[iz]);
      if ([x,y,raw].every(Number.isFinite)) punkte.push({x,y,z:raw*(this.$("sv-einheit").value==="m"?1000:1)});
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
    const triangles=this.triangulate(pts);
    if(!triangles.length) throw new Error("Die eingegebenen Punkte bilden keine zweidimensionale Fläche. Bitte weitere Koordinaten ergänzen.");
    return {xs,ys,points:pts,triangles,count:pts.length};
  }

  triangulate(points) {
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
    }
    return tris.filter(t=>t.every(i=>i<n)).map(t=>t.map(i=>pts[i]));
  }

  interp(d,x,y) {
    const eps=1e-8;
    for(const tri of d.triangles) {
      const [a,b,c]=tri;
      const den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if(Math.abs(den)<1e-12) continue;
      const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den;
      const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den;
      const w=1-u-v;
      if(u>=-eps&&v>=-eps&&w>=-eps) return u*a.z+v*b.z+w*c.z;
    }
    return NaN; // keine Extrapolation außerhalb der von Datenpunkten aufgespannten Fläche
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
    const labels=corners.map(c=>{
      const x=X(c.x), y=Y(c.y), anchor=x<W/2?'start':'end';
      const tx=x+(anchor==='start'?13:-13), ty=Math.max(48,Math.min(H-18,y+(y<H/2?48:-15)));
      const lines=[`P${c.n}: (${fmt(c.x)}; ${fmt(c.y)}) m`,`uz = ${fmt(c.z)} mm`];
      const width=178, height=39, rx=anchor==='end'?tx-width+4:tx-4;
      return `<circle cx="${x}" cy="${y}" r="5.5" class="sv-eckpunkt"/><path d="M ${x} ${y} L ${tx} ${ty-5}" class="sv-fuehrung"/><rect x="${rx}" y="${ty-18}" width="${width}" height="${height}" rx="5" class="sv-label-bg"/><text x="${tx}" y="${ty-3}" text-anchor="${anchor}" class="sv-label"><tspan>${lines[0]}</tspan><tspan x="${tx}" dy="15">${lines[1]}</tspan></text>`;
    }).join('');
    const allPoints=d.points.map(p=>`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="2.4" class="sv-stuetzpunkt"><title>X=${fmt(p.x)} m, Y=${fmt(p.y)} m, uz=${fmt(p.z)} mm</title></circle>`).join('');
    return `<div class="sv-grafik-wrap"><div class="sv-grafik-kopf"><strong>Lage des Rechtecks mit maximaler Verwindung</strong><span>Außenkontur der eingegebenen Koordinaten · Maßstäbliche XY-Darstellung</span></div>
      <svg class="sv-grafik" viewBox="0 0 ${W} ${H}" role="img" aria-label="Koordinatenumrandung mit markiertem Rechteck der maximalen Verwindung">
        <defs><pattern id="sv-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" class="sv-gridlinie" fill="none"/></pattern></defs>
        <rect x="0" y="0" width="${W}" height="${H}" fill="url(#sv-grid)"/>
        <polygon points="${poly}" class="sv-kontur"/>
        ${allPoints}
        <polygon points="${X(best.x)},${Y(best.y)} ${X(best.x)},${Y(best.y+S)} ${X(best.x+L)},${Y(best.y+S)} ${X(best.x+L)},${Y(best.y)}" class="sv-max-rechteck"/>
        ${corners.map(c=>`<circle cx="${X(c.x)}" cy="${Y(c.y)}" r="8" class="sv-eckpunkt-ring"/>`).join('')}
        ${labels}
        <text x="${W-18}" y="${H-18}" text-anchor="end" class="sv-achsentext">X [m] →</text>
        <text x="18" y="24" class="sv-achsentext">Y [m] ↑</text>
      </svg><div class="sv-legende"><span><i class="sv-legende-kontur"></i> Äußere Koordinatenumrandung</span><span><i class="sv-legende-rechteck"></i> Rechteck mit größter Verwindung</span><span><i class="sv-legende-punkt"></i> SOFiSTiK-Stützpunkte</span></div></div>`;
  }

  berechnen() {
    try {
      const d=this.parse(), L=this.zahl(this.$("sv-laenge").value), S=this.zahl(this.$("sv-spur").value);
      const step=this.zahl(this.$("sv-schritt").value);
      if(!(L>0&&S>0&&step>0)) throw new Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
      const xmin=Math.min(...d.points.map(p=>p.x)), xmax=Math.max(...d.points.map(p=>p.x)), ymin=Math.min(...d.points.map(p=>p.y)), ymax=Math.max(...d.points.map(p=>p.y));
      if(xmax-xmin<L || ymax-ymin<S) throw new Error("Der Koordinatenbereich ist kleiner als das gewählte Rechteck.");
      const starts=(min,max,extent)=>{
        const end=max-extent, a=[];
        for(let v=min;v<end-1e-8;v+=step) a.push(v);
        a.push(end);
        return [...new Set(a.map(v=>Number(v.toFixed(9))))];
      };
      const xx=starts(xmin,xmax,L), yy=starts(ymin,ymax,S);
      let best=null, valid=0;
      for(const x of xx) for(const y of yy) {
        const a=this.interp(d,x,y), b=this.interp(d,x,y+S);
        const c=this.interp(d,x+L,y), e=this.interp(d,x+L,y+S);
        if(![a,b,c,e].every(Number.isFinite)) continue;
        const t=Math.abs((e-c)-(b-a)); valid++;
        if(!best || t>best.t) best={x,y,t,a,b,c,e};
      }
      if(!best) throw new Error("Für die Rechteck-Eckpunkte konnten keine Werte interpoliert werden.");
      this.$("sv-status").innerHTML=`<span class="ok">Berechnung abgeschlossen.</span> ${d.count} Datenpunkte, ${valid.toLocaleString("de-DE")} Rechtecklagen untersucht.`;
      this.$("sv-ergebnis").innerHTML=`
        <div class="kennwerte"><div style="font-size:1.05rem;font-weight:700">Größte Verwindung: ${best.t.toLocaleString("de-DE",{minimumFractionDigits:3,maximumFractionDigits:3})} mm</div>
        <p>Rechteck: ${L} m × ${S} m · Startpunkt X = ${best.x.toLocaleString("de-DE")} m, Y = ${best.y.toLocaleString("de-DE")} m</p></div>
        <table><thead><tr><th>Eckpunkt</th><th>X [m]</th><th>Y [m]</th><th>uz [mm]</th></tr></thead><tbody>
        <tr><td>1</td><td>${best.x}</td><td>${best.y}</td><td>${best.a.toFixed(3)}</td></tr>
        <tr><td>2</td><td>${best.x}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.b.toFixed(3)}</td></tr>
        <tr><td>3</td><td>${(best.x+L).toFixed(3)}</td><td>${best.y}</td><td>${best.c.toFixed(3)}</td></tr>
        <tr><td>4</td><td>${(best.x+L).toFixed(3)}</td><td>${(best.y+S).toFixed(3)}</td><td>${best.e.toFixed(3)}</td></tr></tbody></table>
        <p class="hinweis">t = |(${best.e.toFixed(3)} − ${best.c.toFixed(3)}) − (${best.b.toFixed(3)} − ${best.a.toFixed(3)})| mm</p>
        ${this.zeichnung(d,best,L,S)}`;
      this.$("sv-dateninfo").textContent=`${d.count} gültige Punkte · ${d.points.length} Stützpunkte (unregelmäßiges Netz) · X: ${xmin} bis ${xmax} m · Y: ${ymin} bis ${ymax} m.`;
    } catch(e) {
      this.$("sv-status").innerHTML=`<span class="fehler">${e.message}</span>`;
      this.$("sv-ergebnis").innerHTML="";
    }
  }
}
window.addEventListener("DOMContentLoaded",()=>new SofistikAuswertung());
