"use strict";

/** Einfache SOFiSTiK-STO- und BLEC-Vorschau, ohne eval oder externe Bibliotheken. */

/** Objektfang-Hilfen (gemeinsam für Querschnitts- und 3D-Ansicht) */
window.messMarker=function(g,x,y,t){
  const col={Ende:"#1a9850",Ecke:"#e67e22",Mitte:"#2c6fbb",Ursprung:"#c00000",Punkt:"#8e44ad",frei:"#333"}[t]||"#333";
  g.save();g.setLineDash([]);g.strokeStyle=col;g.fillStyle="rgba(255,255,255,.65)";g.lineWidth=2;g.beginPath();
  if(t==="Ende")g.rect(x-5,y-5,10,10);
  else if(t==="Ecke"){g.moveTo(x,y-7);g.lineTo(x+7,y);g.lineTo(x,y+7);g.lineTo(x-7,y);g.closePath();}
  else if(t==="Mitte"){g.moveTo(x,y-7);g.lineTo(x+7,y+5);g.lineTo(x-7,y+5);g.closePath();}
  else if(t==="frei"){g.moveTo(x-6,y);g.lineTo(x+6,y);g.moveTo(x,y-6);g.lineTo(x,y+6);}
  else g.arc(x,y,6,0,Math.PI*2);
  if(t!=="frei")g.fill();g.stroke();
  if(t!=="frei"){g.font="11px system-ui";g.fillStyle=col;g.textAlign="left";g.fillText(t,x+10,y-9);}
  g.restore();
};
window.messLabel=function(g,x,y,text){
  g.save();g.font="12px system-ui";const w=g.measureText(text).width+10;g.fillStyle="rgba(255,255,255,.92)";g.strokeStyle="#333";g.lineWidth=1;
  g.fillRect(x+8,y-24,w,20);g.strokeRect(x+8,y-24,w,20);g.fillStyle="#111";g.textAlign="left";g.fillText(text,x+13,y-10);g.restore();
};

class QuerschnittSeite {
  constructor() {
    this.$ = id => document.getElementById(id); window.qsSeite = this;
    const lp=this.$("qs-leeren").parentElement;lp.insertAdjacentHTML("beforebegin",'<p class="qs-schalter"><label><input type="checkbox" id="qs-auskomm"> Auskommentiertes ($, //) ebenfalls berücksichtigen</label> &nbsp; <label><input type="checkbox" id="qs-dicke" checked> Bleche mit Dicke darstellen (aus: nur Achsen)</label> &nbsp; <label><input type="checkbox" id="qs-messen"> Messen (Objektfang)</label> <span id="qs-messinfo" style="font-size:.85em;color:#555"></span></p>');
    this.auskomm=this.$("qs-auskomm"); this.dicke=this.$("qs-dicke"); this.vars = this.$("qs-variablen"); this.code = this.$("qs-code"); this.canvas = this.$("qs-canvas");
    this.ctx = this.canvas.getContext("2d"); this.sections = []; this.view = { scale: 1, dx: 0, dy: 0 }; this.drag = null;
    this.KEY="sofistik-querschnitte-v1"; this.restore();
    this.auskomm.addEventListener("change",()=>{this.update();this.save();}); this.dicke.addEventListener("change",()=>{this.save();this.draw();});
    this.vars.addEventListener("input", () => { this.update(); this.save(); }); this.code.addEventListener("input", () => { this.update(); this.save(); });
    this.$("qs-auswahl").addEventListener("change", () => { this.save(); this.view = { scale: 1, dx: 0, dy: 0 }; this.draw(); this.renderComponents(); });
    this.$("qs-reset").addEventListener("click", () => this.reset());
    this.$("qs-leeren").addEventListener("click", () => { this.vars.value = ""; this.code.value = ""; this.update(); this.save(); });
    this.$("qs-bauteile").addEventListener("click", async e => {
      const b = e.target.closest("button[data-qs-kontur-copy]"); if (!b) return;
      const ta = this.$("qs-kontur-koordinaten"); if (!ta) return;
      const ok = await kopiereText(ta.value);
      const st = this.$("qs-kontur-status"); if (st) st.textContent = ok ? "Koordinaten kopiert." : "Kopieren nicht möglich – Browser blockiert die Zwischenablage.";
    });
    this.canvas.addEventListener("wheel", e => { if(!e.ctrlKey) return; e.preventDefault(); const r = this.canvas.getBoundingClientRect(), x=e.clientX-r.left-r.width/2, y=e.clientY-r.top-r.height/2, old=this.view.scale, next=Math.max(.15,Math.min(20,old*Math.exp(-e.deltaY*.001))); this.view.dx=x-(x-this.view.dx)*next/old; this.view.dy=y-(y-this.view.dy)*next/old; this.view.scale=next; this.draw(); }, { passive:false });
    this.canvas.addEventListener("pointerdown", e => { this.canvas.setPointerCapture(e.pointerId); this.drag={x:e.clientX,y:e.clientY,dx:this.view.dx,dy:this.view.dy}; this.canvas.style.cursor="grabbing"; });
    this.canvas.addEventListener("pointermove", e => { if(!this.drag)return; this.view.dx=this.drag.dx+e.clientX-this.drag.x; this.view.dy=this.drag.dy+e.clientY-this.drag.y; this.draw(); });
    const end=()=>{this.drag=null;this.canvas.style.cursor="grab";}; this.canvas.addEventListener("pointerup",end); this.canvas.addEventListener("pointercancel",end);
    this.initMessen(); this.canvas.addEventListener("dblclick",()=>this.reset()); window.addEventListener("resize",()=>this.draw()); if(window.ResizeObserver){let _l="";new ResizeObserver(()=>{const r=this.canvas.getBoundingClientRect(),k=Math.round(r.width)+"x"+Math.round(r.height);if(r.width>0&&k!==_l){_l=k;this.draw();}}).observe(this.canvas);} this.update();
  }
  save(){try{localStorage.setItem(this.KEY,JSON.stringify({vars:this.vars.value,code:this.code.value,sel:this.$("qs-auswahl").value,ak:this.auskomm.checked,dk:this.dicke.checked}));}catch(e){}}
  restore(){try{const d=JSON.parse(localStorage.getItem(this.KEY)||"null");if(d){this.vars.value=d.vars||"";this.code.value=d.code||"";this.savedSel=d.sel;this.auskomm.checked=!!d.ak;this.dicke.checked=d.dk!==false;}}catch(e){}}
  zeige(){this.draw();this.renderComponents();}
  reset(){this.view={scale:1,dx:0,dy:0};this.draw();}
  number(expr, values, stack=[]) {
    const s=String(expr).trim().replace(/,/g,"."); let pos=0;
    const ws=()=>{while(/\s/.test(s[pos]||""))pos++;};
    const eat=re=>{ws();const m=s.slice(pos).match(new RegExp("^(?:"+re.source+")"));if(!m)return null;pos+=m[0].length;return m[0];};
    const primary=()=>{ws();if(eat(/\+/))return primary();if(eat(/-/))return -primary();if(eat(/\(/)){const v=add();if(!eat(/\)/))throw Error(`Klammer fehlt in „${expr}“`);return v;}
      const id=eat(/#[\wäöüÄÖÜ]+/);if(id){if(!(id in values))throw Error(`Variable ${id} fehlt.`);if(stack.includes(id))throw Error(`Zyklische Variablendefinition: ${[...stack,id].join(" → ")}`);return this.number(values[id],values,[...stack,id]);}
      const fn=eat(/[A-Za-z]+/);if(fn){const f=fn.toLowerCase(),D=Math.PI/180,F={tan:x=>Math.tan(x*D),sin:x=>Math.sin(x*D),cos:x=>Math.cos(x*D),atan:x=>Math.atan(x)/D,asin:x=>Math.asin(x)/D,acos:x=>Math.acos(x)/D,sqrt:Math.sqrt,abs:Math.abs,div:Math.trunc,int:Math.trunc,exp:Math.exp,ln:Math.log};if(!F[f])throw Error(`Nicht unterstützte Funktion ${fn} in „${expr}“`);if(!eat(/\(/))throw Error(`Argument von ${f} fehlt in „${expr}“`);const a=add();if(!eat(/\)/))throw Error(`Klammer fehlt nach ${f} in „${expr}“`);return F[f](a);}
      const n=eat(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);if(n)return Number(n);throw Error(`Wert „${expr}“ kann nicht ausgewertet werden.`);};
    const mul=()=>{let v=primary();for(;;){if(eat(/\*/))v*=primary();else if(eat(/\//))v/=primary();else return v;}};
    const add=()=>{let v=mul();for(;;){if(eat(/\+/))v+=mul();else if(eat(/-/))v-=mul();else return v;}};
    const v=add();ws();if(pos!==s.length||!Number.isFinite(v))throw Error(`Ungültiger oder nicht endlicher Ausdruck: „${expr}“`);return v;
  }
  on(){return !!(this.auskomm&&this.auskomm.checked);}
  KW=/^(?:STO|LET|PRT|QNR|QW|BLEC|NEFF|QB|QUER|!\*!)/i;
  // Zeile ohne führenden Kommentar; auskommentierte Zeilen nur bei aktivem Schalter und nur wenn danach ein bekannter Befehl folgt.
  unc(l,mark){const m=l.match(/^\s*(?:\$+|\/\/+)\s*/);if(!m)return l;if(!this.on())return "";const r=l.slice(m[0].length);if(!this.KW.test(r))return "";return (mark&&/^QNR/i.test(r)?"@@AK@@ ":"")+r;}
  tail(l){return l.replace(/\/\/.*$/,"").replace(/\$.*$/,"").replace(/!(?!\*!).*$/,"");} // Kommentare: //, $ oder ! (außer !*!Label)
  strip(l,mark){return this.tail(this.unc(l,mark));} // Kommentare: Zeilenanfang $ oder //, Rest nach $ oder //
  lc(t){return String(t).replace(/#[\wäöüÄÖÜ]+/g,m=>m.toLowerCase());} // Groß-/Kleinschreibung bei Variablennamen egal
  variables(text) {
    const defs=[], hints=[], commented={};
    text.split(/\r?\n/).forEach((line0,i)=>{
      const line=this.strip(line0);
      if(!this.on()&&/^\s*(?:\$+|\/\/+)\s*(?:STO|LET)\s*#/i.test(line0)){const cm=line0.match(/(?:STO|LET)\s*(#[\wäöüÄÖÜ]+)/i);if(cm&&!(cm[1].toLowerCase() in commented))commented[cm[1].toLowerCase()]=i+1;}
      const re=/\b(?:STO|LET)\s*(#[\wäöüÄÖÜ]+)[ \t]+((?:(?!\b(?:STO|LET|PRT)\s*#)[^\n])+)/gi; let m;
      while((m=re.exec(line))){const ex=m[2].trim();if(ex){const cmt=line0.replace(/^\s*(?:\$+|\/\/+)\s*/,'').match(/(?:\$|\/\/)(.*)$/);const um=cmt&&cmt[1].match(/\[([^\]]*)\]/);defs.push({name:m[1].toLowerCase(),expr:this.lc(ex),line:i+1,unit:um?um[1].trim():''});}}
    });
    // Reihenfolge ist egal: letzte Definition gilt; Selbstbezug (STO#a #a) nutzt den vorherigen Wert.
    const raw={}, first={}, count={}, units={};
    for(const d of defs){
      const self=new RegExp(d.name.replace(/[#]/g,"#")+"(?![\\wäöüÄÖÜ])","g");
      let expr=d.expr;
      if(self.test(expr)){ if(d.name in raw) expr=expr.replace(self,"("+raw[d.name]+")"); }
      else if(d.name in raw && raw[d.name]!==expr) hints.push(`${d.name} ist mehrfach definiert (Zeile ${first[d.name]} und ${d.line}); die letzte Definition (Zeile ${d.line}) gilt.`);
      raw[d.name]=expr; units[d.name]=d.unit||''; if(!(d.name in first))first[d.name]=d.line; count[d.name]=(count[d.name]||0)+1;
    }
    for(const d of defs){
      for(const ref of new Set(d.expr.match(/#[\wäöüÄÖÜ]+/g)||[])){
        if(ref===d.name)continue;
        if(ref in first && first[ref]>d.line)hints.push(`${ref} wird in Zeile ${d.line} (bei ${d.name}) verwendet, aber erst in Zeile ${first[ref]} definiert. Die Auswertung funktioniert, die Reihenfolge ist jedoch ungewöhnlich.`);
      }
    }
    for(const k of Object.keys(raw)){if(!units[k]){const r=raw[k].trim().match(/^\(?\s*(#[\wäöüÄÖÜ]+)\s*\)?$/);if(r&&units[r[1]])units[k]=units[r[1]];}}
    const vals={}; for(const key of Object.keys(raw)) { try { vals[key]=this.number(raw[key],raw,[key]); } catch(e){} }
    return {raw,values:vals,hints:[...new Set(hints)],first,commented,units};
  }
  parse(text, variables) {
    // Inline-Kommentare bis zum nächsten SOFiSTiK-Befehl überspringen: nützlich, wenn ein kopierter Block keine Zeilenumbrüche enthält.
    const cleaned=this.lc(text);
    // Absichtlich deaktivierte SOFiSTiK-Zeilen beginnen mit $. Entfernen, ohne $!*!Label als aktiven Block zu behandeln.
    const active=cleaned.split(/\r?\n/).map(l=>{const u=this.unc(l,true);return /^\s*!\*!/.test(u)?u:this.tail(u);}).join("\n");
    const starts=[...active.matchAll(/\bQNR\s+([^\s]+)/gi)];
    const sections=[];
    starts.forEach((m,i)=>{
      const start=m.index, end=i+1<starts.length?starts[i+1].index:active.length, raw=active.slice(start,end), qnr=m[1];
      const ls=active.lastIndexOf("\n",start-1)+1,isAk=active.slice(ls,start).includes("@@AK@@");
      const before=active.slice(0,start), lm=[...before.matchAll(/!\*!Label[ \t]*([^\n]*)/gi)].pop();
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
      sections.push({qnr,label:(lm?lm[1].trim():`Querschnitt ${qnr}`)+(isAk?" [auskommentiert]":""),attr,offset,plates});
    });
    return sections;
  }
  update(){
    const {raw,values,hints,commented,units}=this.variables(this.vars.value+"\n"+this.code.value); let errors=[]; this.sections=[]; if(!Object.keys(raw).length)errors.push(`Diagnose: Es wurden 0 Variablendefinitionen erkannt (Variablenfeld: ${this.vars.value.length} Zeichen, Code-Feld: ${this.code.value.length} Zeichen). Prüfen, ob das Variablenfeld die STO#-/LET#-Zeilen enthält.`); else console.log(`[Querschnitte] ${Object.keys(raw).length} Definitionen erkannt, ${Object.keys(values).length} davon auswertbar.`);
    // Fehlende Bezeichner zuerst vollständig melden, selbst wenn der Geometrieparser beim ersten Ausdruck stoppt.
    const active=this.lc(this.code.value).split(/\r?\n/).map(l=>{const u=this.unc(l);return /^\s*!\*!/.test(u)?"":this.tail(u);}).join("\n");
    const refs=[...new Set(active.match(/#[\wäöüÄÖÜ]+/g)||[])];
    for(const ref of refs)if(!(ref in raw))errors.push(`Erforderliche Variable ${ref} ist nicht definiert. Bitte als STO#- oder LET#-Definition ergänzen.`+(ref in commented?` (Sie ist nur auskommentiert definiert, Zeile ${commented[ref]}; Schalter „Auskommentiertes berücksichtigen“ aktivieren oder die Zeile einkommentieren.)`:""));
    for(const ref of refs)if(ref in raw && !(ref in values))errors.push(`Variable ${ref} ist nicht auflösbar; Definition oder abhängige Variablen prüfen.`);
    for(const [k,v] of Object.entries(raw))if(!(k in values) && !refs.includes(k))errors.push(`Variable ${k} ist nicht auflösbar; Definition oder abhängige Variablen prüfen.`);
    try { this.sections=this.parse(this.code.value,values); } catch(e){errors.push(e.message);}
    this.$("qs-status").textContent=this.sections.length?`${this.sections.length} Querschnitt(e) erkannt; ${this.sections.reduce((n,s)=>n+s.plates.length,0)} BLEC-Bleche ausgewertet.`:"Noch keine vollständigen Querschnitte erkannt.";
    this.$("qs-fehler").innerHTML=errors.length?`<strong>Bitte Eingabe prüfen/ergänzen:</strong><ul>${[...new Set(errors)].map(e=>`<li>${this.escape(e)}</li>`).join("")}</ul>`:"";
    this.renderVariables(values,raw,hints,units);
    const sel=this.$("qs-auswahl"), old=sel.value; sel.innerHTML=this.sections.length?this.sections.map((s,i)=>`<option value="${i}">${this.escape(s.label)} (QNR ${this.escape(s.qnr)})</option>`).join(""):"<option value=\"\">Noch kein Querschnitt erkannt</option>";
    if(this.sections.length){sel.disabled=false;const want=old!==""&&this.sections[Number(old)]?old:(this.savedSel!==undefined&&this.sections[Number(this.savedSel)]?this.savedSel:"0");sel.value=want;this.savedSel=undefined;}else sel.disabled=true;
    this.$("qs-reset").disabled=!this.sections.length; this.draw();this.renderComponents();
  }
  escape(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  renderVariables(values,raw,hints=[],units={}){
    const box=this.$("qs-variablenwerte"),keys=Object.keys(raw);
    if(!keys.length){box.innerHTML="";return;}
    const hin=hints.length?`<div class="qs-hinweise"><strong>Hinweis:</strong><ul>${hints.map(h=>`<li>${this.escape(h)}</li>`).join("")}</ul></div>`:"";
    const rows=keys.map(k=>{const ok=k in values;const isNum=/^[-+]?[\d.,]+$/.test(raw[k]);return `<tr class="${ok?"":"fehlt"}"><td><code>${this.escape(k)}</code></td><td class="zahl">${ok?this.escape(Number(values[k]).toLocaleString("de-DE",{maximumFractionDigits:6,useGrouping:false})):"nicht auflösbar"}</td><td class="einheit">${this.escape(units[k]||"–")}</td><td class="def">${isNum?"":this.escape(raw[k])}</td></tr>`;}).join("");
    box.innerHTML=`${hin}<details class="qs-vardetails" open><summary>Variablen (${keys.length})</summary><input type="search" class="qs-varsuche" placeholder="Variable suchen …" value="${(window.qsVarQuery||'').replace(/"/g,'&quot;')}"><div class="qs-vartabelle-wrap"><table class="qs-vartabelle"><thead><tr><th>Variable</th><th>Wert</th><th>Einheit</th><th>Definition</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
    window.qsVarFilter&&window.qsVarFilter(box);
  }
  current(){return this.sections[Number(this.$("qs-auswahl").value)]||null;}
  geometry(section){const Y=section.offset.y,Z=section.offset.z;return section.plates.map(p=>{const dy=p.YE-p.YA,dz=p.ZE-p.ZA,L=Math.hypot(dy,dz);if(L<1e-10)throw Error(`QNR ${section.qnr}: BLEC ${p.id} hat keine Länge.`);const ny=-dz/L,nz=dy/L;return {id:p.id,points:[[p.YA+Y,p.ZA+Z],[p.YE+Y,p.ZE+Z],[p.YE+Y+ny*p.D/2,p.ZE+Z+nz*p.D/2],[p.YA+Y+ny*p.D/2,p.ZA+Z+nz*p.D/2]].map((q,i)=>i<2?[q[0]-ny*p.D/2,q[1]-nz*p.D/2]:q),axis:[[p.YA+Y,p.ZA+Z],[p.YE+Y,p.ZE+Z]],thickness:p.D};});}
  draw(){const c=this.canvas,r=c.getBoundingClientRect();if(r.width<2||r.height<2)return;const dpr=window.devicePixelRatio||1,w=Math.max(r.width,200),h=Math.max(r.height,260);if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);}const g=this.ctx;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.fillStyle="#f4f6f8";g.fillRect(0,0,w,h);this._tr=null;const s=this.current();if(!s){g.fillStyle="#667";g.font="14px system-ui";g.textAlign="center";g.fillText("Querschnitt nach Eingabe vollständig erkannter BLEC-Blöcke hier dargestellt",w/2,h/2);return;}
    let shapes;try{shapes=this.geometry(s);}catch(e){return;}const pts=shapes.flatMap(x=>x.points),bY0=Math.min(...pts.map(p=>p[0])),bY1=Math.max(...pts.map(p=>p[0])),bZ0=Math.min(...pts.map(p=>p[1])),bZ1=Math.max(...pts.map(p=>p[1])),minY=Math.min(bY0,0),maxY=Math.max(bY1,0),minZ=Math.min(bZ0,0),maxZ=Math.max(bZ1,0);const pad=95,fit=Math.min((w-2*pad)/Math.max(maxY-minY,1),(h-2*pad)/Math.max(maxZ-minZ,1));const scale=fit*this.view.scale,ox=(w-(maxY-minY)*scale)/2-minY*scale+this.view.dx,oy=(h-(maxZ-minZ)*scale)/2-minZ*scale+this.view.dy;const X=y=>ox+y*scale, Z=z=>oy+z*scale;this._tr={ox,oy,scale};this._snapPts=this.snapList(shapes);
    // Light grid at a scale-aware interval.
    const span=Math.max(maxY-minY,maxZ-minZ), step=span>5000?1000:span>1000?200:span>300?50:span>100?20:10;g.strokeStyle="#e0e4e8";g.lineWidth=1;g.beginPath();for(let y=Math.ceil(minY/step)*step;y<=maxY;y+=step){g.moveTo(X(y),0);g.lineTo(X(y),h);}for(let z=Math.ceil(minZ/step)*step;z<=maxZ;z+=step){g.moveTo(0,Z(z));g.lineTo(w,Z(z));}g.stroke();
    const colors=["#3977a8","#d07b29","#528b63","#8c68a8","#bf5960","#3e9590"];if(this.dicke.checked)shapes.forEach((sh,i)=>{g.beginPath();sh.points.forEach((p,j)=>j?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));g.closePath();g.fillStyle=colors[i%colors.length];g.globalAlpha=.76;g.fill();g.globalAlpha=1;g.strokeStyle="#163b59";g.lineWidth=1.5;g.stroke();});
    g.save();g.setLineDash([8,5]);g.strokeStyle=this.dicke.checked?"#111":"#163b59";g.lineWidth=this.dicke.checked?1.2:2;shapes.forEach(sh=>{g.beginPath();g.moveTo(X(sh.axis[0][0]),Z(sh.axis[0][1]));g.lineTo(X(sh.axis[1][0]),Z(sh.axis[1][1]));g.stroke();});g.restore();
    g.strokeStyle="#333";g.fillStyle="#333";g.lineWidth=1.3;g.beginPath();const ax0=w-150,ay0=40;g.moveTo(ax0,ay0);g.lineTo(ax0+40,ay0);g.moveTo(ax0,ay0);g.lineTo(ax0,ay0+36);g.stroke();g.font="12px system-ui";g.textAlign="left";g.fillText("+Y",ax0+44,ay0+4);g.fillText("+Z (nach unten)",ax0+6,ay0+50);g.fillStyle="#444";g.fillText(`${s.label} · QNR ${s.qnr} · YM=${s.offset.y} mm · ZM=${s.offset.z} mm`,12,20);
    this.drawDims(g,s,shapes,X,Z,bY0,bY1,bZ0,bZ1,w,h);
    this.drawMess(g,X,Z);
    }
  drawDims(g,s,shapes,X,Z,bY0,bY1,bZ0,bZ1,w,h){
    const uniq=a=>{const r=[];a.slice().sort((x,y)=>x-y).forEach(v=>{if(!r.length||Math.abs(v-r[r.length-1])>0.01)r.push(v);});return r;};
    const ys=uniq(shapes.flatMap(sh=>sh.axis.map(q=>q[0]))),zs=uniq(shapes.flatMap(sh=>sh.axis.map(q=>q[1])));
    g.save();g.strokeStyle="#7a3b00";g.fillStyle="#7a3b00";g.lineWidth=1;g.font="11px system-ui";
    const tick=(x,y)=>{g.beginPath();g.moveTo(x-4,y+4);g.lineTo(x+4,y-4);g.stroke();};
    const hDim=(v0,v1,yy,ext0,ext1)=>{if(Math.abs(v1-v0)<0.01)return;g.beginPath();g.moveTo(X(v0),ext0);g.lineTo(X(v0),yy+4);g.moveTo(X(v1),ext1);g.lineTo(X(v1),yy+4);g.moveTo(X(v0),yy);g.lineTo(X(v1),yy);g.stroke();tick(X(v0),yy);tick(X(v1),yy);const t=this.fmt(v1-v0);if(Math.abs(X(v1)-X(v0))>g.measureText(t).width+6){g.textAlign="center";g.fillText(t,(X(v0)+X(v1))/2,yy-4);}};
    const vDim=(v0,v1,xx,ext0,ext1)=>{if(Math.abs(v1-v0)<0.01)return;g.beginPath();g.moveTo(ext0,Z(v0));g.lineTo(xx+4,Z(v0));g.moveTo(ext1,Z(v1));g.lineTo(xx+4,Z(v1));g.moveTo(xx,Z(v0));g.lineTo(xx,Z(v1));g.stroke();tick(xx,Z(v0));tick(xx,Z(v1));const t=this.fmt(v1-v0);if(Math.abs(Z(v1)-Z(v0))>14){g.save();g.translate(xx-4,(Z(v0)+Z(v1))/2);g.rotate(-Math.PI/2);g.textAlign="center";g.fillText(t,0,0);g.restore();}};
    const yb=Z(Math.max(bZ1,0))+28,yt=yb+26,xr=X(Math.max(bY1,0))+28,xt=xr+26;
    for(let i=0;i<ys.length-1;i++)hDim(ys[i],ys[i+1],yb,Z(bZ1),Z(bZ1));
    hDim(bY0,bY1,yt,Z(bZ1),Z(bZ1));
    for(let i=0;i<zs.length-1;i++)vDim(zs[i],zs[i+1],xr,X(bY1),X(bY1));
    vDim(bZ0,bZ1,xt,X(bY1),X(bY1));
    // Blechdicken
    g.fillStyle="#333";g.textAlign="left";shapes.forEach(sh=>{const mx=(X(sh.axis[0][0])+X(sh.axis[1][0]))/2,mz=(Z(sh.axis[0][1])+Z(sh.axis[1][1]))/2;g.fillText("t="+this.fmt(sh.thickness),mx+4,mz-5);});
    // Ursprung
    const ox=X(0),oz=Z(0);g.strokeStyle="#c00000";g.fillStyle="#c00000";g.lineWidth=1.6;g.setLineDash([]);g.beginPath();g.moveTo(ox-12,oz);g.lineTo(ox+22,oz);g.moveTo(ox,oz-12);g.lineTo(ox,oz+22);g.stroke();g.beginPath();g.arc(ox,oz,4,0,Math.PI*2);g.stroke();g.font="bold 12px system-ui";g.textAlign="left";g.fillText("Ursprung (Y=0, Z=0)",ox+8,oz-8);g.font="11px system-ui";g.fillText("y",ox+24,oz+4);g.fillText("z",ox+3,oz+34);
    g.restore();
    }

  // ---------- Messen mit Objektfang ----------
  snapList(shapes){
    const L=[],seen=new Set(),add=(y,z,t)=>{const k=t+Math.round(y*100)+"_"+Math.round(z*100);if(seen.has(k))return;seen.add(k);L.push({y,z,t});};
    shapes.forEach(sh=>sh.axis.forEach(p=>add(p[0],p[1],"Ende")));
    shapes.forEach(sh=>sh.points.forEach(p=>add(p[0],p[1],"Ecke")));
    shapes.forEach(sh=>{add((sh.axis[0][0]+sh.axis[1][0])/2,(sh.axis[0][1]+sh.axis[1][1])/2,"Mitte");const n=sh.points.length;sh.points.forEach((p,i)=>{const q=sh.points[(i+1)%n];add((p[0]+q[0])/2,(p[1]+q[1])/2,"Mitte");});});
    add(0,0,"Ursprung");return L;
  }
  initMessen(){
    const ms=this.ms={on:false,pts:[],hov:null},cv=this.canvas,cb=this.$("qs-messen");let pd=null;
    cb.addEventListener("change",()=>{ms.on=cb.checked;ms.pts=[];ms.hov=null;cv.style.cursor=ms.on?"crosshair":"grab";this.messInfo();this.draw();});
    cv.addEventListener("pointerdown",e=>{pd={x:e.clientX,y:e.clientY};});
    cv.addEventListener("pointerup",e=>{if(!ms.on||!pd)return;const moved=Math.hypot(e.clientX-pd.x,e.clientY-pd.y);pd=null;if(moved>4||e.button!==0)return;const p=this.fang(e);if(!p)return;ms.pts=ms.pts.length>=2?[p]:ms.pts.concat([p]);this.messInfo();this.draw();cv.style.cursor="crosshair";});
    cv.addEventListener("pointermove",e=>{if(!ms.on||this.drag)return;ms.hov=this.fang(e);this.draw();});
    cv.addEventListener("pointerleave",()=>{if(ms.hov){ms.hov=null;this.draw();}});
    window.addEventListener("keydown",e=>{if(e.key==="Escape"&&ms.on){ms.pts=[];ms.hov=null;this.messInfo();this.draw();}});
  }
  fang(e){
    const tr=this._tr;if(!tr)return null;const r=this.canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,prio={Ende:0,Ecke:1,Mitte:2,Ursprung:3};
    let best=null,bs=1e9;for(const o of this._snapPts||[]){const d=Math.hypot(tr.ox+o.y*tr.scale-x,tr.oy+o.z*tr.scale-y);if(d>12)continue;const sc=d+prio[o.t]*3;if(sc<bs){bs=sc;best=o;}}
    return best?{y:best.y,z:best.z,t:best.t}:{y:(x-tr.ox)/tr.scale,z:(y-tr.oy)/tr.scale,t:"frei"};
  }
  messText(a,b){const dy=b.y-a.y,dz=b.z-a.z;return `L = ${this.fmt(Math.hypot(dy,dz))} mm   ΔY = ${this.fmt(dy)}   ΔZ = ${this.fmt(dz)}`;}
  messInfo(){const el=this.$("qs-messinfo"),p=this.ms.pts;el.textContent=!this.ms.on?"":p.length===2?this.messText(p[0],p[1])+" (Esc: löschen)":p.length===1?"Zweiten Punkt wählen …":"Ersten Punkt wählen (Ende, Ecke, Mitte, Ursprung werden gefangen)";}
  drawMess(g,X,Z){
    const ms=this.ms;if(!ms||!ms.on||!this._tr)return;const P=ms.pts.slice();let live=false;
    if(P.length===1&&ms.hov){P.push(ms.hov);live=true;}
    if(P.length===2){g.save();g.strokeStyle="#d6204a";g.lineWidth=1.8;g.setLineDash(live?[4,4]:[]);g.beginPath();g.moveTo(X(P[0].y),Z(P[0].z));g.lineTo(X(P[1].y),Z(P[1].z));g.stroke();g.restore();
      window.messLabel(g,(X(P[0].y)+X(P[1].y))/2,(Z(P[0].z)+Z(P[1].z))/2,this.messText(P[0],P[1]));}
    ms.pts.forEach(p=>window.messMarker(g,X(p.y),Z(p.z),p.t==="frei"?"frei":p.t));
    if(ms.hov&&!ms.pts.includes(ms.hov))window.messMarker(g,X(ms.hov.y),Z(ms.hov.z),ms.hov.t);
  }
  /** Signed polygon area; positive means counterclockwise in (y,z). */
  area2(poly){let a=0;for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length];a+=p[0]*q[1]-q[0]*p[1];}return a;}
  /** Point-in-polygon test; all BLEC outlines are convex quadrilaterals, but ray crossing also tolerates either winding. */
  insideStrict(p,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }return inside;}
  /** Collect edge split parameters at a segment intersection, including collinear overlaps. */
  splitAt(A,B,C,D,ts,eps=1e-8){
    const r=[B[0]-A[0],B[1]-A[1]],q=[D[0]-C[0],D[1]-C[1]],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],ca=[C[0]-A[0],C[1]-A[1]],den=cross(r,q),rr=r[0]*r[0]+r[1]*r[1]||1;
    if(Math.abs(den)>eps){const t=cross(ca,q)/den,u=cross(ca,r)/den;if(t>=-eps&&t<=1+eps&&u>=-eps&&u<=1+eps)ts.push(Math.max(0,Math.min(1,t)));return;}
    if(Math.abs(cross(ca,r))>eps)return;
    for(const P of [C,D]){const t=((P[0]-A[0])*r[0]+(P[1]-A[1])*r[1])/rr;if(t>=-eps&&t<=1+eps)ts.push(Math.max(0,Math.min(1,t)));}
  }
  /**
   * Union boundary of the BLEC plate polygons, returned as separate closed loops, clockwise in (y,z).
   * Edges are split at crossings and overlap endpoints; internal edge pieces are dropped and coincident reverse edges cancel.
   */
  outline(section){
    const polys=this.geometry(section).map(sh=>{const p=sh.points.map(q=>q.slice());if(this.area2(p)<0)p.reverse();return p;});
    const raw=[];
    polys.forEach((poly,pi)=>poly.forEach((A,i)=>{
      const B=poly[(i+1)%poly.length],ts=[0,1];
      polys.forEach((other,pj)=>{if(pj===pi)return;other.forEach((C,j)=>this.splitAt(A,B,C,other[(j+1)%other.length],ts));});
      ts.sort((a,b)=>a-b);const uniq=ts.filter((t,j)=>!j||Math.abs(t-ts[j-1])>1e-8);
      for(let j=0;j+1<uniq.length;j++){
        const t0=uniq[j],t1=uniq[j+1];if(t1-t0<1e-8)continue;
        const P=[A[0]+(B[0]-A[0])*t0,A[1]+(B[1]-A[1])*t0],Q=[A[0]+(B[0]-A[0])*t1,A[1]+(B[1]-A[1])*t1];
        const dx=Q[0]-P[0],dy=Q[1]-P[1],len=Math.hypot(dx,dy);if(len<1e-8)continue;
        const eps=Math.max(1e-5,Math.min(len*1e-4,1e-2)),M=[(P[0]+Q[0])/2,(P[1]+Q[1])/2],nx=-dy/len*eps,ny=dx/len*eps;
        const left=polys.some(other=>this.insideStrict([M[0]+nx,M[1]+ny],other)),right=polys.some(other=>this.insideStrict([M[0]-nx,M[1]-ny],other));
        if(left===right)continue;                                                  // beide Seiten innen oder außen: keine Kontur
        raw.push(left?{a:P,b:Q}:{a:Q,b:P});                                        // Kontur stets mit Querschnitt innen links

      }
    }));
    const key=p=>`${Math.round(p[0]*1e5)}|${Math.round(p[1]*1e5)}`, edges=new Map();
    for(const e of raw){const ka=key(e.a),kb=key(e.b);if(ka===kb)continue;const rev=kb+">"+ka,k=ka+">"+kb;if(edges.has(rev)){edges.delete(rev);continue;}if(!edges.has(k))edges.set(k,{...e,ka,kb,used:false});}
    const outgoing=new Map();for(const e of edges.values()){if(!outgoing.has(e.ka))outgoing.set(e.ka,[]);outgoing.get(e.ka).push(e);}
    const loops=[];
    for(const seed of edges.values()){
      if(seed.used)continue;const loop=[seed.a];let e=seed,guard=0;
      while(e&&!e.used&&guard++<edges.size+2){e.used=true;loop.push(e.b);if(e.kb===seed.ka)break;
        const cand=(outgoing.get(e.kb)||[]).filter(x=>!x.used);if(!cand.length){e=null;break;}
        const dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1];
        const turn=z=>Math.atan2(dx*(z.b[1]-z.a[1])-dy*(z.b[0]-z.a[0]),dx*(z.b[0]-z.a[0])+dy*(z.b[1]-z.a[1]));   // Drehwinkel, links > 0
        cand.sort((x,y)=>turn(y)-turn(x));e=cand[0];                                   // am engsten links abbiegen: getrennte Umrisse bleiben getrennt
      }
      if(loop.length>=4&&key(loop[0])===key(loop[loop.length-1])){loop.pop();const c=this.cleanLoop(loop);if(c.length>=3)loops.push(c);}
    }
    // Außenkonturen zuerst (größte Fläche zuerst); Aussparungen laufen von selbst gegenläufig
    return loops.sort((a,b)=>Math.abs(this.area2(b))-Math.abs(this.area2(a)));
  }
  /**
   * Konturpunkte bereinigen: auf 0,001 mm runden, doppelte und auf einer Geraden liegende Zwischenpunkte entfernen,
   * Start im Punkt mit kleinstem Z (dann kleinstem Y). Der Umlaufsinn bleibt wie ermittelt: Material liegt links der Laufrichtung
   * (Y nach rechts, Z nach oben gerechnet), das ist bei Z nach unten ein Umlauf im Uhrzeigersinn; Aussparungen laufen gegenläufig.
   */
  cleanLoop(loop){
    const pts=loop.map(p=>[Math.round(p[0]*1000)/1000,Math.round(p[1]*1000)/1000]);
    for(let ch=true;ch&&pts.length>=3;){
      ch=false;
      for(let i=0;i<pts.length;i++){
        const a=pts[(i+pts.length-1)%pts.length],b=pts[i],c=pts[(i+1)%pts.length],la=Math.hypot(b[0]-a[0],b[1]-a[1]),lb=Math.hypot(c[0]-b[0],c[1]-b[1]);
        if(!la||!lb){pts.splice(i,1);ch=true;break;}
        const cr=((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))/(la*lb),dot=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);
        if(Math.abs(cr)<1e-9&&dot>=0){pts.splice(i,1);ch=true;break;}
      }
    }
    if(pts.length<3)return [];
    let k=0;pts.forEach((q,i)=>{const r=pts[k];if(q[1]<r[1]||(q[1]===r[1]&&q[0]<r[0]))k=i;});
    return [...pts.slice(k),...pts.slice(0,k)];
  }
  /** Zahl für SOFiSTiK: Punkt als Dezimaltrenner, kein Tausendertrennzeichen, höchstens 3 Nachkommastellen. */
  num(x){const r=Math.round(x*1000)/1000;return String(Object.is(r,-0)?0:r);}
  konturText(section){return this.outline(section).map(loop=>loop.map(([y,z])=>`${this.num(y)} ${this.num(z)}`).join("\n")).join("\n\n");}
  renderComponents(){
    const s=this.current(),box=this.$("qs-bauteile");if(!s){box.innerHTML="";return;}
    let shapes,contour;
    try{shapes=this.geometry(s);contour=this.konturText(s);}catch(e){box.innerHTML=`<p class="fehler">${this.escape(e.message)}</p>`;return;}
    box.innerHTML=`<h3>BLEC-Bauteile</h3><table class="qs-tabelle"><thead><tr><th>BLEC</th><th>YA [mm]</th><th>ZA [mm]</th><th>YE [mm]</th><th>ZE [mm]</th><th>D [mm]</th></tr></thead><tbody>${s.plates.map(p=>`<tr><td>${p.id}</td><td>${this.fmt(p.YA+s.offset.y)}</td><td>${this.fmt(p.ZA+s.offset.z)}</td><td>${this.fmt(p.YE+s.offset.y)}</td><td>${this.fmt(p.ZE+s.offset.z)}</td><td>${this.fmt(p.D)}</td></tr>`).join("")}</tbody></table>
      <h3>Umfahrungsmethode – Konturkoordinaten (im Uhrzeigersinn)</h3>
      <p class="hinweis">Je Zeile ein Punkt: <code>y z</code> in mm (Punkt als Dezimaltrenner), Umlauf im Uhrzeigersinn bei nach unten gerichteter Z-Achse wie in der Grafik. Aussparungen (Hohlräume) folgen als eigene Kontur im Gegensinn, getrennte Umrisse sind durch eine Leerzeile getrennt. Nur Eckpunkte, keine Zwischenpunkte auf geraden Kanten.</p>
      <label class="qs-datengruppe"><span>y z [mm]</span><textarea id="qs-kontur-koordinaten" rows="8" readonly spellcheck="false">${this.escape(contour)}</textarea></label>
      <button type="button" class="knopf" data-qs-kontur-copy>Koordinaten kopieren</button> <span id="qs-kontur-status" aria-live="polite"></span>`;
  }
  fmt(x){return Number(x).toLocaleString("de-DE",{maximumFractionDigits:3,useGrouping:false});}
}

(function(){
  window.qsVarQuery=window.qsVarQuery||"";
  window.qsVarFilter=function(root){
    const t=(window.qsVarQuery||"").trim().toLowerCase();
    root.querySelectorAll(".qs-vartabelle").forEach(tb=>{
      let n=0;
      tb.querySelectorAll("tbody tr").forEach(tr=>{
        const ok=!t||tr.textContent.toLowerCase().includes(t);
        tr.style.display=ok?"":"none"; if(ok)n++;
      });
      let m=tb.parentElement.nextElementSibling;
      const wrap=tb.parentElement;
      let hint=wrap.querySelector(".qs-keintreffer");
      if(!n){ if(!hint){hint=document.createElement("p");hint.className="qs-keintreffer";hint.textContent="Keine Treffer";wrap.appendChild(hint);} }
      else if(hint) hint.remove();
    });
  };
  document.addEventListener("input",e=>{
    const el=e.target;
    if(!el.classList||!el.classList.contains("qs-varsuche"))return;
    window.qsVarQuery=el.value;
    document.querySelectorAll(".qs-varsuche").forEach(o=>{if(o!==el)o.value=el.value;});
    window.qsVarFilter(document);
  });
})();
