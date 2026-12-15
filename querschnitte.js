"use strict";

/** Einfache SOFiSTiK-STO- und BLEC-Vorschau, ohne eval oder externe Bibliotheken. */
class QuerschnittSeite {
  constructor() {
    this.$ = id => document.getElementById(id);
    this.vars = this.$("qs-variablen"); this.code = this.$("qs-code"); this.canvas = this.$("qs-canvas");
    this.ctx = this.canvas.getContext("2d"); this.sections = []; this.view = { scale: 1, dx: 0, dy: 0 }; this.drag = null;
    this.vars.addEventListener("input", () => this.update()); this.code.addEventListener("input", () => this.update());
    this.$("qs-auswahl").addEventListener("change", () => { this.view = { scale: 1, dx: 0, dy: 0 }; this.draw(); this.renderComponents(); });
    this.$("qs-reset").addEventListener("click", () => this.reset());
    this.$("qs-leeren").addEventListener("click", () => { this.vars.value = ""; this.code.value = ""; this.update(); });
    this.canvas.addEventListener("wheel", e => { e.preventDefault(); const r = this.canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top, old=this.view.scale, next=Math.max(.15,Math.min(20,old*Math.exp(-e.deltaY*.001))); this.view.dx=x-(x-this.view.dx)*next/old; this.view.dy=y-(y-this.view.dy)*next/old; this.view.scale=next; this.draw(); }, { passive:false });
    this.canvas.addEventListener("pointerdown", e => { this.canvas.setPointerCapture(e.pointerId); this.drag={x:e.clientX,y:e.clientY,dx:this.view.dx,dy:this.view.dy}; this.canvas.style.cursor="grabbing"; });
    this.canvas.addEventListener("pointermove", e => { if(!this.drag)return; this.view.dx=this.drag.dx+e.clientX-this.drag.x; this.view.dy=this.drag.dy+e.clientY-this.drag.y; this.draw(); });
    const end=()=>{this.drag=null;this.canvas.style.cursor="grab";}; this.canvas.addEventListener("pointerup",end); this.canvas.addEventListener("pointercancel",end);
    this.canvas.addEventListener("dblclick",()=>this.reset()); window.addEventListener("resize",()=>this.draw()); this.update();
  }
  zeige(){this.draw();this.renderComponents();}
  zeige(){this.draw();this.renderComponents();}
  reset(){this.view={scale:1,dx:0,dy:0};this.draw();}
  number(expr, values, stack=[]) {
    const s=String(expr).trim().replace(/,/g,"."); let pos=0;
    const ws=()=>{while(/\s/.test(s[pos]||""))pos++;};
    const eat=re=>{ws();const m=s.slice(pos).match(re);if(!m)return null;pos+=m[0].length;return m[0];};
    const primary=()=>{ws();if(eat(/\+/))return primary();if(eat(/-/))return -primary();if(eat(/\(/)){const v=add();if(!eat(/\)/))throw Error(`Klammer fehlt in „${expr}“`);return v;}
      const id=eat(/#[\wäöüÄÖÜ]+/);if(id){if(!(id in values))throw Error(`Variable ${id} fehlt.`);if(stack.includes(id))throw Error(`Zyklische Variablendefinition: ${[...stack,id].join(" → ")}`);return this.number(values[id],values,[...stack,id]);}
      const fn=eat(/[A-Za-z]+/);if(fn){if(fn.toLowerCase()!=="tan")throw Error(`Nicht unterstützte Funktion ${fn} in „${expr}“`);if(!eat(/\(/))throw Error(`Argument von tan fehlt in „${expr}“`);const a=add();if(!eat(/\)/))throw Error(`Klammer fehlt nach tan in „${expr}“`);return Math.tan(a*Math.PI/180);}
      const n=eat(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);if(n)return Number(n);throw Error(`Wert „${expr}“ kann nicht ausgewertet werden.`);};
    const mul=()=>{let v=primary();for(;;){if(eat(/\*/))v*=primary();else if(eat(/\//))v/=primary();else return v;}};
    const add=()=>{let v=mul();for(;;){if(eat(/\+/))v+=mul();else if(eat(/-/))v-=mul();else return v;}};
    const v=add();ws();if(pos!==s.length||!Number.isFinite(v))throw Error(`Ungültiger oder nicht endlicher Ausdruck: „${expr}“`);return v;
  }
  variables(text) {
    const out={};
    // STO-Zeilen dürfen Kommentare und mehrere Einträge je Zeile enthalten.
    for(const line0 of text.split(/\r?\n/)){
      const line=line0.replace(/\/\/.*$/,"");
      const re=/STO\s*(#[\wäöüÄÖÜ]+)\s+([^\s$]+)/gi; let m;
      while((m=re.exec(line)))out[m[1]]=m[2];
    }
    const vals={}; for(const key of Object.keys(out)) { try { vals[key]=this.number(out[key],{...vals,...out},[key]); } catch(e){} }
    return {raw:out,values:vals};
  }
  parse(text, variables) {
    // Inline-Kommentare bis zum nächsten SOFiSTiK-Befehl überspringen: nützlich, wenn ein kopierter Block keine Zeilenumbrüche enthält.
    const cleaned=String(text).replace(/\/\/.*?(?=\b(?:QNR|BLEC)\b|!\*!\s*Label|$)/gis, "");
    // Absichtlich deaktivierte SOFiSTiK-Zeilen beginnen mit $. Entfernen, ohne $!*!Label als aktiven Block zu behandeln.
    const lines=cleaned.split(/\r?\n/).filter(l=>!/^\s*\$/.test(l));
    const active=lines.join(" ");
    const labels=[...active.matchAll(/!\*!Label\s*([^\n!]*?)(?=\s+(?:QNR\s+\d+)|$)/gi)];
    const starts=[...active.matchAll(/\bQNR\s+([^\s]+)/gi)];
    const sections=[];
    starts.forEach((m,i)=>{
      const start=m.index, end=i+1<starts.length?starts[i+1].index:active.length, raw=active.slice(start,end), qnr=m[1];
      const before=active.slice(0,start), lm=[...before.matchAll(/!\*!Label\s*([^\n]*?)(?=\s+QNR\s+[^\s]+|$)/gi)].pop();
      const attr={};const keys=["MNR","MBW","ZM","YM","BTYP","BEZ"];
      for(const key of keys){const rx=new RegExp(`\\b${key}\\s+("[^"]*"|'[^']*'|[^\\s]+)`,"i"),mm=raw.match(rx);if(mm)attr[key]=mm[1].replace(/^['"]|['"]$/g,"");}
      const plates=[...raw.matchAll(/\bBLEC\s+(?:'[^']*'|"[^"]*"|[^\s]+)([\s\S]*?)(?=\bBLEC\s+|$)/gi)].map((b,j)=>{
        const chunk=b[1], props={}; for(const k of ["YA","ZA","YE","ZE","D"]){const re=new RegExp(`\\b${k}\\s+([^\\s]+)`,"i"),v=chunk.match(re);if(v)props[k]=this.number(v[1],variables);}
        if(Object.keys(props).length<5)throw Error(`QNR ${qnr}: BLEC ${j+1} benötigt YA, ZA, YE, ZE und D.`);
        if(!(props.D>0))throw Error(`QNR ${qnr}: Blechdicke D muss größer als 0 sein.`);
        return {id:j+1,...props};
      });
      if(!plates.length)throw Error(`QNR ${qnr}: Keine BLEC-Bleche gefunden.`);
      const offset={y:attr.YM===undefined?0:this.number(attr.YM,variables),z:attr.ZM===undefined?0:this.number(attr.ZM,variables)};
      sections.push({qnr,label:lm?lm[1].trim():`Querschnitt ${qnr}`,attr,offset,plates});
    });
    return sections;
  }
  update(){
    const {raw,values}=this.variables(this.vars.value); let errors=[]; this.sections=[];
    // Fehlende Bezeichner zuerst vollständig melden, selbst wenn der Geometrieparser beim ersten Ausdruck stoppt.
    const active=this.code.value.replace(/\/\/.*?(?=\b(?:QNR|BLEC)\b|!\*!\s*Label|$)/gis, "").split(/\r?\n/).filter(l=>!/^\s*\$/.test(l)).join("\n");
    const refs=[...new Set(active.match(/#[\wäöüÄÖÜ]+/g)||[])];
    for(const ref of refs)if(!(ref in raw))errors.push(`Erforderliche Variable ${ref} ist nicht definiert. Bitte als STO-Definition ergänzen.`);
    for(const ref of refs)if(ref in raw && !(ref in values))errors.push(`Variable ${ref} ist nicht auflösbar; Definition oder abhängige Variablen prüfen.`);
    for(const [k,v] of Object.entries(raw))if(!(k in values) && !refs.includes(k))errors.push(`Variable ${k} ist nicht auflösbar; Definition oder abhängige Variablen prüfen.`);
    try { this.sections=this.parse(this.code.value,values); } catch(e){errors.push(e.message);}
    this.$("qs-status").textContent=this.sections.length?`${this.sections.length} Querschnitt(e) erkannt; ${this.sections.reduce((n,s)=>n+s.plates.length,0)} BLEC-Bleche ausgewertet.`:"Noch keine vollständigen Querschnitte erkannt.";
    this.$("qs-fehler").innerHTML=errors.length?`<strong>Bitte Eingabe prüfen/ergänzen:</strong><ul>${[...new Set(errors)].map(e=>`<li>${this.escape(e)}</li>`).join("")}</ul>`:"";
    this.renderVariables(values,raw);
    const sel=this.$("qs-auswahl"), old=sel.value; sel.innerHTML=this.sections.length?this.sections.map((s,i)=>`<option value="${i}">${this.escape(s.label)} (QNR ${this.escape(s.qnr)})</option>`).join(""):"<option value=\"\">Noch kein Querschnitt erkannt</option>";
    if(this.sections.length){sel.disabled=false;sel.value=this.sections[Number(old)]?old:"0";}else sel.disabled=true;
    this.$("qs-reset").disabled=!this.sections.length; this.draw();this.renderComponents();
  }
  escape(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  renderVariables(values,raw){const box=this.$("qs-variablenwerte"),keys=Object.keys(raw);if(!keys.length){box.innerHTML="";return;}box.innerHTML=`<h3>Aufgelöste Variablen</h3><div class="qs-variablenliste">${keys.map(k=>`<div class="qs-variable ${k in values?"":"fehlt"}"><code>${this.escape(k)}</code><strong>${k in values?this.escape(Number(values[k]).toLocaleString("de-DE",{maximumFractionDigits:6})):"nicht auflösbar"}</strong><small>STO ${this.escape(raw[k])}</small></div>`).join("")}</div>`;}
  current(){return this.sections[Number(this.$("qs-auswahl").value)]||null;}
  geometry(section){const Y=section.offset.y,Z=section.offset.z;return section.plates.map(p=>{const dy=p.YE-p.YA,dz=p.ZE-p.ZA,L=Math.hypot(dy,dz);if(L<1e-10)throw Error(`QNR ${section.qnr}: BLEC ${p.id} hat keine Länge.`);const ny=-dz/L,nz=dy/L;return {id:p.id,points:[[p.YA+Y,p.ZA+Z],[p.YE+Y,p.ZE+Z],[p.YE+Y+ny*p.D,p.ZE+Z+nz*p.D],[p.YA+Y+ny*p.D,p.ZA+Z+nz*p.D]],thickness:p.D};});}
  draw(){const c=this.canvas,r=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1,w=Math.max(r.width,200),h=Math.max(r.height,260);if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}const g=this.ctx;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.fillStyle="#f4f6f8";g.fillRect(0,0,w,h);const s=this.current();if(!s){g.fillStyle="#667";g.font="14px system-ui";g.textAlign="center";g.fillText("Querschnitt nach Eingabe vollständig erkannter BLEC-Blöcke hier dargestellt",w/2,h/2);return;}
    let shapes;try{shapes=this.geometry(s);}catch(e){return;}const pts=shapes.flatMap(x=>x.points),minY=Math.min(...pts.map(p=>p[0])),maxY=Math.max(...pts.map(p=>p[0])),minZ=Math.min(...pts.map(p=>p[1])),maxZ=Math.max(...pts.map(p=>p[1]));const pad=55,fit=Math.min((w-2*pad)/Math.max(maxY-minY,1),(h-2*pad)/Math.max(maxZ-minZ,1));const scale=fit*this.view.scale,ox=(w-(maxY-minY)*scale)/2-minY*scale+this.view.dx,oy=h-(h-(maxZ-minZ)*scale)/2+minZ*scale+this.view.dy;const X=y=>ox+y*scale, Z=z=>oy-z*scale;
    // Light grid at a scale-aware interval.
    const span=Math.max(maxY-minY,maxZ-minZ), step=span>5000?1000:span>1000?200:span>300?50:span>100?20:10;g.strokeStyle="#e0e4e8";g.lineWidth=1;g.beginPath();for(let y=Math.ceil((minY+section.offset.y*0)/step)*step;y<=maxY;y+=step){g.moveTo(X(y),0);g.lineTo(X(y),h);}for(let z=Math.ceil(minZ/step)*step;z<=maxZ;z+=step){g.moveTo(0,Z(z));g.lineTo(w,Z(z));}g.stroke();
    const colors=["#3977a8","#d07b29","#528b63","#8c68a8","#bf5960","#3e9590"];shapes.forEach((sh,i)=>{g.beginPath();sh.points.forEach((p,j)=>j?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));g.closePath();g.fillStyle=colors[i%colors.length];g.globalAlpha=.76;g.fill();g.globalAlpha=1;g.strokeStyle="#163b59";g.lineWidth=1.5;g.stroke();});
    g.strokeStyle="#333";g.fillStyle="#333";g.lineWidth=1.3;g.beginPath();g.moveTo(pad,h-pad);g.lineTo(pad+40,h-pad);g.moveTo(pad,h-pad);g.lineTo(pad,h-pad-40);g.stroke();g.font="12px system-ui";g.fillText("+Y [mm]",pad+43,h-pad+4);g.fillText("+Z [mm]",pad-8,h-pad-44);g.fillStyle="#444";g.fillText(`${s.label} · QNR ${s.qnr} · YM=${s.offset.y} mm · ZM=${s.offset.z} mm`,12,20);
    }
  renderComponents(){const s=this.current(),box=this.$("qs-bauteile");if(!s){box.innerHTML="";return;}try{this.geometry(s);}catch(e){box.innerHTML=`<p class="fehler">${this.escape(e.message)}</p>`;return;}box.innerHTML=`<h3>BLEC-Bauteile</h3><table class="qs-tabelle"><thead><tr><th>BLEC</th><th>YA [mm]</th><th>ZA [mm]</th><th>YE [mm]</th><th>ZE [mm]</th><th>D [mm]</th></tr></thead><tbody>${s.plates.map(p=>`<tr><td>${p.id}</td><td>${this.fmt(p.YA+s.offset.y)}</td><td>${this.fmt(p.ZA+s.offset.z)}</td><td>${this.fmt(p.YE+s.offset.y)}</td><td>${this.fmt(p.ZE+s.offset.z)}</td><td>${this.fmt(p.D)}</td></tr>`).join("")}</tbody></table>`;}
  fmt(x){return Number(x).toLocaleString("de-DE",{maximumFractionDigits:3});}
}
