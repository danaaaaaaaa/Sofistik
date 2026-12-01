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
    let delimiter = "\t";
    if (!zeilen[0].includes("\t")) delimiter = zeilen[0].includes(";") ? ";" : (zeilen[0].includes(",") ? "," : null);
    const split = line => delimiter ? line.split(delimiter).map(x => x.trim()) : line.split(/\s+/);
    const first = split(zeilen[0]);
    const norm = s => s.toLowerCase().replace(/[\[\]()]/g, "").replace(/ä/g,"a").replace(/ü/g,"u");
    const header = first.map(norm);
    const find = tests => header.findIndex(h => tests.some(t => h === t || h.startsWith(t+" ") || h.includes(t)));
    let ix = find(["x"]), iy = find(["y"]), iz = find(["uz","u z","verschiebung z","wz"]);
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
    if (punkte.length < 4) throw new Error("Es wurden weniger als vier gültige Datenpunkte erkannt. Bitte Spalten X, Y und uz prüfen.");
    const xs=[...new Set(punkte.map(p=>p.x))].sort((a,b)=>a-b);
    const ys=[...new Set(punkte.map(p=>p.y))].sort((a,b)=>a-b);
    if(xs.length<2 || ys.length<2) throw new Error("Es werden mindestens zwei X- und zwei Y-Koordinaten benötigt.");
    const grid=new Map();
    for(const p of punkte) {
      const key=p.x+"|"+p.y;
      if(grid.has(key)) throw new Error(`Doppelte Koordinate gefunden: X=${p.x}, Y=${p.y}.`);
      grid.set(key,p.z);
    }
    if(grid.size !== xs.length*ys.length) throw new Error("Das Raster ist nicht vollständig rechteckig. Für jede X/Y-Kombination muss ein uz-Wert vorliegen.");
    return {xs,ys,grid,count:punkte.length};
  }

  interp(d,x,y) {
    const bracket=(a,v)=>{
      if(v<a[0]-1e-8 || v>a[a.length-1]+1e-8) return null;
      let i=0;
      while(i<a.length-2 && a[i+1]<v-1e-9) i++;
      const f=(v-a[i])/(a[i+1]-a[i]);
      return [i,Math.max(0,Math.min(1,f))];
    };
    const bx=bracket(d.xs,x), by=bracket(d.ys,y);
    if(!bx||!by) return NaN;
    const [i,fx]=bx,[j,fy]=by;
    const x0=d.xs[i],x1=d.xs[i+1],y0=d.ys[j],y1=d.ys[j+1];
    const z00=d.grid.get(x0+"|"+y0),z10=d.grid.get(x1+"|"+y0);
    const z01=d.grid.get(x0+"|"+y1),z11=d.grid.get(x1+"|"+y1);
    return (1-fx)*(1-fy)*z00+fx*(1-fy)*z10+(1-fx)*fy*z01+fx*fy*z11;
  }

  berechnen() {
    try {
      const d=this.parse(), L=this.zahl(this.$("sv-laenge").value), S=this.zahl(this.$("sv-spur").value);
      const step=this.zahl(this.$("sv-schritt").value);
      if(!(L>0&&S>0&&step>0)) throw new Error("Länge, Spurweite und Suchraster müssen größer als 0 sein.");
      const xmin=d.xs[0], xmax=d.xs[d.xs.length-1], ymin=d.ys[0], ymax=d.ys[d.ys.length-1];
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
        <p class="hinweis">t = |(${best.e.toFixed(3)} − ${best.c.toFixed(3)}) − (${best.b.toFixed(3)} − ${best.a.toFixed(3)})| mm</p>`;
      this.$("sv-dateninfo").textContent=`${d.count} gültige Punkte · ${d.xs.length} X-Koordinaten × ${d.ys.length} Y-Koordinaten · X: ${xmin} bis ${xmax} m · Y: ${ymin} bis ${ymax} m.`;
    } catch(e) {
      this.$("sv-status").innerHTML=`<span class="fehler">${e.message}</span>`;
      this.$("sv-ergebnis").innerHTML="";
    }
  }
}
window.addEventListener("DOMContentLoaded",()=>new SofistikAuswertung());
