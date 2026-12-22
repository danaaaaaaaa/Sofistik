"use strict";

/**
 * system3d.js - Reiter "System": SOFiMSHC-Systemeingabe (SPT, SLN, STO/LET, LOOP, IF) einlesen und als 3D-Modell darstellen.
 * Variablen kommen aus dem Variablenfeld des Reiters "Querschnitte" und aus STO/LET im Systemcode.
 * Querschnitte (QNR) werden aus dem Reiter "Querschnitte" übernommen und entlang der Strukturlinien extrudiert.
 */
class SystemSeite {
  constructor() {
    this.$ = id => document.getElementById(id);
    this.code = this.$("sys-code"); this.cv = this.$("sys-canvas");
    this.cv.insertAdjacentHTML("beforebegin", '<div class="sys-schritte" id="sys-schritte" aria-label="Schrittweiser Systemaufbau"><button type="button" data-step="prev" title="Vorheriger Schritt" aria-label="Vorheriger Schritt">◀</button><button type="button" data-step="play" title="Aufbau abspielen" aria-label="Aufbau abspielen">▶</button><button type="button" data-step="next" title="Nächster Schritt" aria-label="Nächster Schritt">▶|</button><input type="range" min="0" max="0" value="0" data-step="range" aria-label="Systemaufbauschritt"><span data-step="label">Kein Schrittverlauf</span></div>');
    this.stepUi = this.$("sys-schritte"); this.stepIndex = 0; this.playTimer = null;
    this.KEY = "sofistik-system-v1";
    const lp = this.$("sys-leeren").parentElement;
    lp.insertAdjacentHTML("beforebegin", '<p class="qs-schalter">' +
      '<label><input type="checkbox" id="sys-auskomm"> Auskommentiertes ($, //) ebenfalls berücksichtigen</label> &nbsp; ' +
      '<label><input type="checkbox" id="sys-ext" checked> Querschnitte extrudieren (aus: nur Linien)</label> &nbsp; ' +
      '<label><input type="checkbox" id="sys-achsen"> Systemachsen</label> &nbsp; ' +
      '<label><input type="checkbox" id="sys-punkte" checked> Punkte / Lager</label> &nbsp; ' +
      '<label><input type="checkbox" id="sys-messen"> Messen (Objektfang)</label> <span id="sys-messinfo" style="font-size:.85em;color:#555"></span></p>');
    window.qsUmbau({leeren:"sys-leeren",auskomm:"sys-auskomm",canvas:"sys-canvas",info:"sys-messinfo",tools:[{id:"sys-messen",icon:"\u{1F4CF}",title:"Messen (Objektfang)"}]});
    this.cb = { ak: this.$("sys-auskomm"), ext: this.$("sys-ext"), achsen: this.$("sys-achsen"), pts: this.$("sys-punkte") };
    this.model = null; this._stepState = { pts: new Map(), slns: [] }; this._stepStateIndex = 0; this.hidden = new Set();
    this.cam = { yaw: -0.6, pitch: 0.5, zoom: 1, px: 0, py: 0 };
    this.ctr = [0, 0, 0]; this.R = 1; this.drag = null;
    this.restore();
    this.code.addEventListener("input", () => { this.save(); this.update(); });
    for (const c of Object.values(this.cb)) c.addEventListener("change", () => { this.save(); this.update(); });
    this.$("sys-leeren").addEventListener("click", () => { this.code.value = ""; this.save(); this.update(); });
    this.$("sys-reset").addEventListener("click", () => this.resetView());
    this.stepUi.querySelector('[data-step="prev"]').addEventListener("click", () => this.setStep(this.stepIndex - 1));
    this.stepUi.querySelector('[data-step="next"]').addEventListener("click", () => this.setStep(this.stepIndex + 1));
    this.stepUi.querySelector('[data-step="range"]').addEventListener("input", e => this.setStep(Number(e.target.value)));
    this.stepUi.querySelector('[data-step="play"]').addEventListener("click", () => this.togglePlayback());
    this.cv.addEventListener("dblclick", () => this.resetView());
    this.cv.addEventListener("contextmenu", e => e.preventDefault());
    // Verhindert browserseitiges Auto-Scrollen beim Drücken des Mausrads.
    this.cv.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); }, { passive: false });
    this.cv.addEventListener("auxclick", e => { if (e.button === 1) e.preventDefault(); });
    this.cv.addEventListener("pointerdown", e => { if (e.button === 1) e.preventDefault(); this.cv.setPointerCapture(e.pointerId); this.drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button !== 0 }; });
    this.cv.addEventListener("pointermove", e => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; this.drag.x = e.clientX; this.drag.y = e.clientY;
      if (this.drag.pan) { this.cam.px += dx; this.cam.py += dy; }
      else { this.cam.yaw += dx * 0.01; this.cam.pitch = Math.max(-1.5, Math.min(1.5, this.cam.pitch + dy * 0.01)); }
      this.draw();
    });
    const end = () => { this.drag = null; };
    this.cv.addEventListener("pointerup", end); this.cv.addEventListener("pointercancel", end);
    this.cv.addEventListener("wheel", e => { if(!e.ctrlKey) return; e.preventDefault(); const r = this.cv.getBoundingClientRect(), ux = e.clientX - r.left - r.width / 2, uy = e.clientY - r.top - r.height / 2, old = this.cam.zoom, nz = Math.max(0.1, Math.min(200, old * (e.deltaY < 0 ? 1.15 : 1 / 1.15))), q = nz / old; this.cam.px = ux - (ux - this.cam.px) * q; this.cam.py = uy - (uy - this.cam.py) * q; this.cam.zoom = nz; this.draw(); }, { passive: false });
    window.addEventListener("resize", () => this.draw());
    if (window.ResizeObserver) { let l = ""; new ResizeObserver(() => { const r = this.cv.getBoundingClientRect(), k = Math.round(r.width) + "x" + Math.round(r.height); if (r.width > 0 && k !== l) { l = k; this.draw(); } }).observe(this.cv); }
    this.initMessen();
    this.update();
  }
  save() { try { localStorage.setItem(this.KEY, JSON.stringify({ code: this.code.value, ak: this.cb.ak.checked, ext: this.cb.ext.checked, ach: this.cb.achsen.checked, pts: this.cb.pts.checked })); } catch (e) {} }
  restore() { try { const d = JSON.parse(localStorage.getItem(this.KEY) || "null"); if (d) { this.code.value = d.code || ""; this.cb.ak.checked = !!d.ak; this.cb.ext.checked = d.ext !== false; this.cb.achsen.checked = !!d.ach; this.cb.pts.checked = d.pts !== false; } } catch (e) {} }
  zeige() { this.update(); }
  resetView() { this.cam = { yaw: -0.6, pitch: 0.5, zoom: 1, px: 0, py: 0 }; this.draw(); }
  esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  fmt(x) { return Number(x).toLocaleString("de-DE", { maximumFractionDigits: 4 }); }

  // ---------- Ausdrucksauswertung (ohne eval) ----------
  ev(expr, V, used) {
    const s = String(expr).replace(/\s+/g, ""); let p = 0;
    const D = Math.PI / 180;
    const F = { tan: x => Math.tan(x * D), sin: x => Math.sin(x * D), cos: x => Math.cos(x * D), atan: x => Math.atan(x) / D, asin: x => Math.asin(x) / D, acos: x => Math.acos(x) / D, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, div: Math.trunc, int: Math.trunc };
    const is = t => s.startsWith(t, p);
    const cmp = () => {
      const a = add();
      for (const op of ["==", "<>", "!=", "<=", ">=", "<", ">"]) if (is(op)) { p += op.length; const b = add(); return ({ "==": a === b, "<>": a !== b, "!=": a !== b, "<=": a <= b, ">=": a >= b, "<": a < b, ">": a > b })[op] ? 1 : 0; }
      return a;
    };
    const add = () => { let v = mul(); for (;;) { if (is("+")) { p++; v += mul(); } else if (is("-")) { p++; v -= mul(); } else return v; } };
    const mul = () => { let v = pow(); for (;;) { if (is("*")) { p++; v *= pow(); } else if (is("/")) { p++; v /= pow(); } else return v; } };
    const pow = () => { const b = un(); if (is("^")) { p++; return Math.pow(b, pow()); } return b; };
    const un = () => { if (is("+")) { p++; return un(); } if (is("-")) { p++; return -un(); } return prim(); };
    const prim = () => {
      if (is("(")) { p++; const v = cmp(); if (!is(")")) throw Error(`Klammer fehlt in „${expr}“`); p++; return v; }
      let m = s.slice(p).match(/^#[\wäöüÄÖÜ]+/);
      if (m) { p += m[0].length; const k = m[0].toLowerCase(); if (!(k in V)) throw Error(`Variable ${k} ist nicht definiert.`); if (used) used.add(k); return V[k]; }
      m = s.slice(p).match(/^[A-Za-z]+/);
      if (m) { const f = m[0].toLowerCase(); p += m[0].length; if (!F[f]) throw Error(`Nicht unterstützte Funktion ${m[0]} in „${expr}“`); if (!is("(")) throw Error(`Klammer fehlt nach ${f}`); p++; const a = cmp(); if (!is(")")) throw Error(`Klammer fehlt nach ${f} in „${expr}“`); p++; return F[f](a); }
      m = s.slice(p).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (m) { p += m[0].length; return Number(m[0]); }
      throw Error(`Wert „${expr}“ kann nicht ausgewertet werden.`);
    };
    if (!s) throw Error("Leerer Ausdruck");
    const v = cmp();
    if (p !== s.length || !Number.isFinite(v)) throw Error(`Ungültiger Ausdruck: „${expr}“`);
    return v;
  }

  // ---------- Zeilen bereinigen und in Anweisungsbaum überführen ----------
  clean(l) {
    const m = l.match(/^\s*(?:\$+|\/\/+)\s*/);
    if (m) {
      if (!this.cb.ak.checked) return "";
      const r = l.slice(m[0].length);
      if (!/^(?:sto|let|spt|sptp|spts|sln|slnb|loop|endloop|if|elseif|else|endif)\b/i.test(r)) return "";
      l = r;
    }
    l = l.replace(/\/\/.*$/, "").replace(/\$.*$/, "");
    if (/^\s*!/.test(l)) return "";
    return l.replace(/(^|\s)!(?=\s|$)/g, " ").trim();
  }
  build(text, errs) {
    const root = [], st = [{ body: root, node: null }]; let label = "";
    text.split(/\r?\n/).forEach((raw, i) => {
      const lm = raw.match(/^\s*!\*!Label[ \t]*(.*)$/i); if (lm) { label = lm[1].trim(); return; }
      const t = this.clean(raw); if (!t) return;
      const w = t.match(/^([A-Za-z]+)/); if (!w) return;
      const cmd = w[1].toLowerCase(), no = i + 1, top = st[st.length - 1];
      if (cmd === "loop") { const n = { t: "loop", text: t, line: no, body: [] }; top.body.push(n); st.push({ body: n.body, node: n }); }
      else if (cmd === "endloop") { if (top.node && top.node.t === "loop") st.pop(); else errs(no, "ENDLOOP ohne passendes LOOP."); }
      else if (cmd === "if") { const n = { t: "if", cond: t.slice(2).replace(/\bTHEN\b/i, ""), line: no, then: [], other: [] }; top.body.push(n); st.push({ body: n.then, node: n }); }
      else if (cmd === "elseif") {
        if (top.node && top.node.t === "if" && top.body === top.node.then) {
          // ELSEIF = verschachteltes IF im ELSE-Zweig; ENDIF schließt die gesamte Kette.
          const n = { t: "if", cond: t.slice(6).replace(/\bTHEN\b/i, ""), line: no, then: [], other: [] };
          top.node.other.push(n); top.node = n; top.body = n.then;
        } else errs(no, "ELSEIF ohne passendes IF (oder nach ELSE).");
      }
      else if (cmd === "else") { if (top.node && top.node.t === "if") top.body = top.node.other; else errs(no, "ELSE ohne passendes IF."); }
      else if (cmd === "endif") { if (top.node && top.node.t === "if") st.pop(); else errs(no, "ENDIF ohne passendes IF."); }
      else top.body.push({ t: "cmd", cmd, text: t, line: no, label });
    });
    if (st.length > 1) errs(st[st.length - 1].node.line, "Block (LOOP/IF) wird nicht geschlossen.");
    return root;
  }
  kv(text, keys) {
    const bez = (text.match(/BEZ\s+["']([^"']*)["']/i) || [])[1] || "";
    const t = text.replace(/BEZ\s+"[^"]*"/i, " ").replace(/BEZ\s+'[^']*'/i, " ");
    const tok = t.split(/\s+/).filter(Boolean); tok.shift();
    const map = {}, first = []; let cur = null;
    for (const x of tok) { const u = x.toUpperCase(); if (keys.has(u) && !x.startsWith("#")) { cur = u; map[cur] = map[cur] || []; } else if (cur) map[cur].push(x); else first.push(x); }
    return { first, map, bez };
  }

  // ---------- Ausführung ----------
  run(code, init) {
    const V = { ...init }, used = new Set(), M = { pts: new Map(), slns: [], errors: [], infos: [], missing: new Map(), ignored: new Set(), timelineCapped: false, timeline: [{ type: "start", line: 0, caption: "Systemstart" }] };
    const copySln = s => ({ ...s, p1: s.p1 && s.p1.slice(), p2: s.p2 && s.p2.slice(), drx: s.drx && s.drx.slice() });
    const record = (n, ctx, delta) => { if (M.timeline.length >= 100000) { M.timelineCapped = true; return; } const c = ctx.length ? ` · ${ctx.join(" · ")}` : ""; M.timeline.push({ ...delta, line: n.line, caption: `${n.text}${c}` }); };
    const seen = new Set();
    const err = (line, msg) => {
      const key = line + "|" + msg; if (seen.has(key)) return; seen.add(key);
      const mv = msg.match(/^Variable (#[\wäöüÄÖÜ]+) ist nicht definiert/);
      if (mv) { if (!M.missing.has(mv[1])) M.missing.set(mv[1], line); } else M.errors.push(`Zeile ${line}: ${msg}`);
    };
    const nodes = this.build(code, err);
    const E = (e, vv) => this.ev(e, V, used);
    const SPTK = new Set(["NR", "X", "Y", "Z", "FIX", "NX", "SX", "GRP"]);
    const SLNK = new Set(["NR", "STYP", "GRP", "QNR", "DRX", "SLNB", "X1", "X2", "NPA", "NPE"]);
    const IGN = new Set(["spts", "sptp", "prt", "kopf", "echo", "steu", "ende", "unit", "syst", "prog", "kapitel"]);
    let steps = 0, lastSln = null, pending = null; // pending: SLN, deren Anfangs-/Endpunkt erst in den folgenden SLNB-Zeilen kommen
    const vec3 = (arr, nm) => { if (!arr || arr.length < 3) throw Error(`${nm} benötigt drei Werte.`); return arr.slice(0, 3).map(x => E(x)); };
    const applySln = (s, map) => {
      if (map.X1) s.p1 = vec3(map.X1, "X1");
      if (map.X2) s.p2 = vec3(map.X2, "X2");
      if (map.NPA) { const n = E(map.NPA.join("")), q = M.pts.get(n); if (!q) throw Error(`Punkt NPA ${n} existiert nicht.`); s.p1 = [q.x, q.y, q.z]; }
      if (map.NPE) { const n = E(map.NPE.join("")), q = M.pts.get(n); if (!q) throw Error(`Punkt NPE ${n} existiert nicht.`); s.p2 = [q.x, q.y, q.z]; }
      if (map.DRX) s.drx = vec3(map.DRX, "DRX");
      if (map.GRP) s.grp = E(map.GRP.join(""));
      if (map.QNR) { let q = map.QNR.join(""); if (q.startsWith("#")) q = String(E(q)); s.qnr = q; }
    };
    // Unvollständige SLN, auf die keine (vervollständigende) SLNB folgte, als Fehler melden.
    const flush = () => { if (pending) { const p = pending; pending = null; err(p.line, `SLN ${p.nr}: Anfangs- und Endpunkt (X1/X2 oder NPA/NPE) fehlen.`); } };
    const exec = (list, loopContext = []) => {
      for (const n of list) {
        if (++steps > 3000000) throw Error("Zu viele Rechenschritte (Endlosschleife?).");
        if (!(n.t === "cmd" && n.cmd === "slnb")) flush();
        try {
          if (n.t === "loop") {
            const m = n.text.match(/^loop\s*(#[\wäöüÄÖÜ]+)\s+(.+)$/i); if (!m) throw Error("LOOP erwartet Laufvariable und Anzahl.");
            const cnt = Math.trunc(E(m[2])); if (cnt > 100000) throw Error("LOOP-Anzahl zu groß.");
            for (let i = 0; i < cnt; i++) { V[m[1].toLowerCase()] = i; exec(n.body, loopContext.concat(`${m[1]} = ${i} (${i + 1}/${cnt})`)); }
          } else if (n.t === "if") { exec(E(n.cond) ? n.then : n.other, loopContext); }
          else {
            const c = n.cmd;
            if (c === "sto" || c === "let") {
              const m = n.text.match(/^(?:sto|let)\s*(#[\wäöüÄÖÜ]+)\s+(.+)$/i); if (!m) throw Error("Zuweisung erwartet Name und Wert.");
              V[m[1].toLowerCase()] = E(m[2]);
            } else if (c === "spt") {
              const { first, map, bez } = this.kv(n.text, SPTK);
              const nr = E((map.NR || first).join("")), g = k => map[k] ? E(map[k].join("")) : 0;
              const q = { nr, x: g("X"), y: g("Y"), z: g("Z"), fix: map.FIX ? map.FIX.join(" ") : "", bez, line: n.line }; M.pts.set(nr, q); record(n, loopContext, { type: "point", value: { ...q } });
            } else if (c === "sln") {
              const { first, map, bez } = this.kv(n.text, SLNK);
              const s = { nr: E((map.NR || first).join("")), grp: 0, qnr: "", drx: [0, 0, 1], p1: null, p2: null, line: n.line, label: n.label, bez };
              applySln(s, map);
              if (!s.p1 || !s.p2) { pending = s; lastSln = s; } // Punkte folgen in SLNB-Zeile(n)
              else { M.slns.push(s); lastSln = s; record(n, loopContext, { type: "sln", index: M.slns.length - 1, value: copySln(s) }); }
            } else if (c === "slnb") {
              if (!lastSln) throw Error("SLNB ohne vorherige SLN.");
              if (pending) {
                applySln(pending, this.kv(n.text, SLNK).map);
                if (pending.p1 && pending.p2) { const s = pending; pending = null; M.slns.push(s); lastSln = s; record(n, loopContext, { type: "sln", index: M.slns.length - 1, value: copySln(s) }); }
              } else { applySln(lastSln, this.kv(n.text, SLNK).map); record(n, loopContext, { type: "sln", index: M.slns.length - 1, value: copySln(lastSln) }); }
            } else if (!IGN.has(c)) M.ignored.add(c.toUpperCase());
          }
        } catch (e) { err(n.line, e.message); }
      }
    };
    try { exec(nodes); } catch (e) { M.errors.push(e.message); }
    flush();
    M.V = V; M.used = used; return M;
  }

  // ---------- Querschnitte aus dem Reiter "Querschnitte" ----------
  sections() {
    const qs = window.qsSeite, map = new Map(); if (!qs) return { map, vals: {} };
    let vals = {}; try { vals = qs.variables(qs.vars.value).values; } catch (e) {}
    for (const s of qs.sections || []) if (!map.has(String(s.qnr))) map.set(String(s.qnr), s);
    // QB-Rechteckquerschnitte (ideeller Träger): Rechteck H x B, zentriert, Höhenlage -ZM (Annahme: z positiv nach unten, ZM wie in QS 7 entgegengesetzt)
    try {
      const txt = qs.lc(qs.code.value).split(/\r?\n/).map(l => qs.strip(l)).join("\n");
      for (const m of txt.matchAll(/\bQB\s+(\S+)([^\n]*)/gi)) {
        const g = k => { const r = m[2].match(new RegExp("\\b" + k + "\\s+(\\S+)", "i")); return r ? qs.number(r[1], vals) : 0; };
        const H = g("H"), B = g("B"), zc = -g("ZM");
        if (H > 0 && B > 0 && !map.has(m[1])) map.set(m[1], { qnr: m[1], label: "QB " + m[1], offset: { y: 0, z: 0 }, plates: [{ id: 1, YA: -B / 2, ZA: zc, YE: B / 2, ZE: zc, D: H }] });
      }
    } catch (e) {}
    return { map, vals };
  }

  update() {
    if (this.playTimer) { clearInterval(this.playTimer); this.playTimer = null; }
    const { map, vals } = this.sections();
    const M = this.run(this.code.value, vals); this.model = M; this.secMap = map;
    const grp = new Map(); for (const s of M.slns) { if (!grp.has(s.grp)) grp.set(s.grp, { n: 0, name: s.label || "" }); grp.get(s.grp).n++; }
    this.groups = [...grp.entries()].sort((a, b) => a[0] - b[0]).map(([g, v], i) => ({ g, ...v, hue: (i * 67 + 210) % 360 }));
    const miss = new Set(); for (const s of M.slns) for (const q of String(s.qnr).split(".")) if (q && !map.has(q)) miss.add(q);
    const infos = [];
    if (miss.size) infos.push(`Querschnitt(e) ${[...miss].join(", ")} sind im Reiter „Querschnitte“ nicht (vollständig) definiert; die zugehörigen Linien werden nur als Linie gezeichnet.`);
    if (M.ignored.size) infos.push(`Nicht ausgewertete Befehle: ${[...M.ignored].join(", ")}.`);
    // Grenzen
    const P = []; for (const q of M.pts.values()) P.push([q.x, q.y, q.z]); for (const s of M.slns) { P.push(s.p1, s.p2); }
    if (P.length) {
      const d = P.map(p => [p[0], -p[1], -p[2]]), lo = [0, 1, 2].map(i => Math.min(...d.map(p => p[i]))), hi = [0, 1, 2].map(i => Math.max(...d.map(p => p[i])));
      this.ctr = lo.map((v, i) => (v + hi[i]) / 2); this.R = Math.max(0.5, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
    }
    this.$("sys-status").textContent = M.slns.length || M.pts.size ? `${M.pts.size} Punkte, ${M.slns.length} Strukturlinien in ${this.groups.length} Gruppe(n) erkannt.` : "Noch kein System erkannt.";
    let h = "";
    if (M.missing.size) h += `<strong>Fehlende Variablen – bitte im Variablenfeld (Reiter „Querschnitte“) oder per STO/LET im Systemcode ergänzen:</strong><ul>${[...M.missing].map(([k, l]) => `<li><code>${this.esc(k)}</code> (erstmals benötigt in Zeile ${l})</li>`).join("")}</ul>`;
    if (M.errors.length) h += `<strong>Bitte Eingabe prüfen:</strong><ul>${M.errors.slice(0, 40).map(e => `<li>${this.esc(e)}</li>`).join("")}${M.errors.length > 40 ? `<li>… und ${M.errors.length - 40} weitere</li>` : ""}</ul>`;
    this.$("sys-fehler").innerHTML = h;
    this.$("sys-hinweise").innerHTML = infos.length ? `<div class="qs-hinweise"><ul>${infos.map(i => `<li>${this.esc(i)}</li>`).join("")}</ul></div>` : "";
    const uv = [...M.used].filter(k => k in M.V).sort();
    this.$("sys-variablen").innerHTML = uv.length ? `<details class="qs-vardetails"><summary>Verwendete Variablen (${uv.length})</summary><input type="search" class="qs-varsuche" placeholder="Variable suchen …" value="${(window.qsVarQuery||'').replace(/"/g,'&quot;')}"><div class="qs-vartabelle-wrap"><table class="qs-vartabelle"><thead><tr><th>Variable</th><th>Wert</th></tr></thead><tbody>${uv.map(k => `<tr><td><code>${this.esc(k)}</code></td><td class="zahl">${this.fmt(M.V[k])}</td></tr>`).join("")}</tbody></table></div></details>` : "";
    window.qsVarFilter && window.qsVarFilter(this.$("sys-variablen"));
    this.$("sys-gruppen").innerHTML = this.groups.map(g => `<label class="sys-grp"><input type="checkbox" data-g="${g.g}" ${this.hidden.has(g.g) ? "" : "checked"}><span class="sys-chip" style="background:hsl(${g.hue},55%,45%)"></span>GRP ${g.g}${g.name ? " – " + this.esc(g.name.replace(/^Eingabe\s*/i, "")) : ""} (${g.n})</label>`).join(" ");
    this.$("sys-gruppen").querySelectorAll("input").forEach(i => i.addEventListener("change", () => { const g = Number(i.dataset.g); if (i.checked) this.hidden.delete(g); else this.hidden.add(g); this.draw(); }));
    this.stepIndex = Math.max(0, M.timeline.length - 1); this._stepState = { pts: new Map(), slns: [] }; this._stepStateIndex = 0; this.refreshStepUi();
    this.draw();
  }


  currentModel() {
    const tl = this.model && this.model.timeline; if (!tl || !tl.length) return this.model;
    const target = Math.max(0, Math.min(this.stepIndex, tl.length - 1));
    if (!this._stepState || target < this._stepStateIndex) { this._stepState = { pts: new Map(), slns: [] }; this._stepStateIndex = 0; }
    for (let i = this._stepStateIndex + 1; i <= target; i++) {
      const e = tl[i];
      if (e.type === "point") this._stepState.pts.set(e.value.nr, { ...e.value });
      else if (e.type === "sln") { const v = e.value, copy = { ...v, p1: v.p1 && v.p1.slice(), p2: v.p2 && v.p2.slice(), drx: v.drx && v.drx.slice() }; if (e.index === this._stepState.slns.length) this._stepState.slns.push(copy); else this._stepState.slns[e.index] = copy; }
    }
    this._stepStateIndex = target; return this._stepState;
  }
  refreshStepUi() {
    const tl = this.model && this.model.timeline || [], range = this.stepUi.querySelector('[data-step="range"]'), label = this.stepUi.querySelector('[data-step="label"]'), play = this.stepUi.querySelector('[data-step="play"]');
    range.max = String(Math.max(0, tl.length - 1)); range.value = String(Math.max(0, Math.min(this.stepIndex, tl.length - 1)));
    const step = tl[this.stepIndex]; label.textContent = (step ? `${this.stepIndex + 1}/${tl.length} · ${step.line ? `Zeile ${step.line} · ` : ""}${step.caption}` : "Kein Schrittverlauf") + (this.model && this.model.timelineCapped ? " · Verlauf bei 100.000 Schritten begrenzt" : "");
    this.stepUi.querySelector('[data-step="prev"]').disabled = this.stepIndex <= 0; this.stepUi.querySelector('[data-step="next"]').disabled = this.stepIndex >= tl.length - 1;
    play.textContent = this.playTimer ? "❚❚" : "▶"; play.title = this.playTimer ? "Wiedergabe anhalten" : "Aufbau abspielen";
    range.disabled = tl.length <= 1;
  }
  setStep(n) {
    const total = this.model && this.model.timeline ? this.model.timeline.length : 1;
    this.stepIndex = Math.max(0, Math.min(total - 1, n)); this.refreshStepUi(); this.draw();
  }
  togglePlayback() {
    if (this.playTimer) { clearInterval(this.playTimer); this.playTimer = null; this.refreshStepUi(); return; }
    if (!this.model || !this.model.timeline || this.model.timeline.length < 2) return;
    if (this.stepIndex >= this.model.timeline.length - 1) this.setStep(0);
    this.playTimer = setInterval(() => {
      if (this.stepIndex >= this.model.timeline.length - 1) { clearInterval(this.playTimer); this.playTimer = null; this.refreshStepUi(); return; }
      this.setStep(this.stepIndex + 1);
    }, 500);
    this.refreshStepUi();
  }

  // ---------- Messen mit Objektfang ----------
  initMessen() {
    const ms = this.ms = { on: false, pts: [], hov: null, raf: 0 }, cv = this.cv, cb = this.$("sys-messen"); let pd = null;
    cb.addEventListener("change", () => { ms.on = cb.checked; ms.pts = []; ms.hov = null; cv.style.cursor = ms.on ? "crosshair" : ""; this.messInfo(); this.draw(); });
    cv.addEventListener("pointerdown", e => { pd = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener("pointerup", e => {
      if (!ms.on || !pd) return; const moved = Math.hypot(e.clientX - pd.x, e.clientY - pd.y); pd = null;
      if (moved > 4 || e.button !== 0 || e.shiftKey) return; const p = this.fang(e); if (!p) return;
      ms.pts = ms.pts.length >= 2 ? [p] : ms.pts.concat([p]); this.messInfo(); this.overlayDraw();
    });
    cv.addEventListener("pointermove", e => {
      if (!ms.on || this.drag) return; ms.hov = this.fang(e);
      if (!ms.raf) ms.raf = requestAnimationFrame(() => { ms.raf = 0; this.overlayDraw(); });
    });
    cv.addEventListener("pointerleave", () => { if (ms.hov) { ms.hov = null; this.overlayDraw(); } });
    window.addEventListener("keydown", e => { if (e.key === "Escape" && ms.on) { ms.pts = []; ms.hov = null; this.messInfo(); this.overlayDraw(); } });
  }
  fang(e) {
    const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, prio = { Ende: 0, Ecke: 1, Mitte: 2, Punkt: 0 };
    let best = null, bs = 1e9;
    for (const o of this._snap || []) { const d = Math.hypot(o.x - x, o.y - y); if (d > 12) continue; const sc = d + prio[o.t] * 3; if (sc < bs) { bs = sc; best = o; } }
    return best ? { w: best.w, t: best.t } : null;
  }
  f3(v) { return Number(v).toLocaleString("de-DE", { maximumFractionDigits: 3 }); }
  messText(a, b) { const d = [b.w[0] - a.w[0], b.w[1] - a.w[1], b.w[2] - a.w[2]]; return `L = ${this.f3(Math.hypot(...d))} m   ΔX = ${this.f3(d[0])}   ΔY = ${this.f3(d[1])}   ΔZ = ${this.f3(d[2])}`; }
  messInfo() { const el = this.$("sys-messinfo"), p = this.ms.pts; el.textContent = !this.ms.on ? "" : p.length === 2 ? this.messText(p[0], p[1]) + " (Esc: löschen)" : p.length === 1 ? "Zweiten Punkt wählen …" : "Ersten Punkt wählen (Ende, Ecke, Mitte, Punkt werden gefangen)"; }
  overlayDraw() {
    if (!this._bg || !this._v) return; const g = this.cv.getContext("2d"), dpr = window.devicePixelRatio || 1;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.drawImage(this._bg, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0); this.overlay(g);
  }
  overlay(g) {
    const ms = this.ms; if (!ms || !ms.on || !this._v) return; const { W, H, k } = this._v, P = ms.pts.slice(); let live = false;
    if (P.length === 1 && ms.hov) { P.push(ms.hov); live = true; }
    const S = P.map(p => this.scr(p.w, W, H, k));
    if (P.length === 2) {
      g.save(); g.strokeStyle = "#d6204a"; g.lineWidth = 1.8; g.setLineDash(live ? [4, 4] : []); g.beginPath(); g.moveTo(S[0].x, S[0].y); g.lineTo(S[1].x, S[1].y); g.stroke(); g.restore();
      window.messLabel(g, (S[0].x + S[1].x) / 2, (S[0].y + S[1].y) / 2, this.messText(P[0], P[1]));
    }
    ms.pts.forEach(p => { const s = this.scr(p.w, W, H, k); window.messMarker(g, s.x, s.y, p.t); });
    if (ms.hov && !ms.pts.includes(ms.hov)) { const s = this.scr(ms.hov.w, W, H, k); window.messMarker(g, s.x, s.y, ms.hov.t); }
  }

  // ---------- 3D-Darstellung ----------
  rot(d) { const { yaw, pitch } = this.cam, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); const x = d[0] * cy - d[1] * sy, y = d[0] * sy + d[1] * cy; return { sx: x, up: d[2] * cp + y * sp, dep: y * cp - d[2] * sp }; }
  scr(w, W, H, k) { const d = [w[0] - this.ctr[0], -w[1] - this.ctr[1], -w[2] - this.ctr[2]], r = this.rot(d); return { x: W / 2 + this.cam.px + r.sx * k, y: H / 2 + this.cam.py - r.up * k, z: r.dep }; }
  frame(s) {
    const a = s.p1, b = s.p2, ex = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...ex); if (L < 1e-9) return null;
    ex[0] /= L; ex[1] /= L; ex[2] /= L;
    let z = s.drx.slice(); const dt = z[0] * ex[0] + z[1] * ex[1] + z[2] * ex[2]; z = z.map((v, i) => v - dt * ex[i]);
    let lz = Math.hypot(...z); if (lz < 1e-9) { z = [0, 0, 1]; const d2 = ex[2]; z = z.map((v, i) => v - d2 * ex[i]); lz = Math.hypot(...z); if (lz < 1e-9) { z = [1, 0, 0]; lz = 1; } }
    z = z.map(v => v / lz);
    const y = [z[1] * ex[2] - z[2] * ex[1], z[2] * ex[0] - z[0] * ex[2], z[0] * ex[1] - z[1] * ex[0]];
    return { ex, ey: y, ez: z };
  }
  /** Eckpunkte (Rechteck je Blech) im Querschnitt in m: Array pro Blech von vier [y,z]. */
  corners(sec) {
    return sec.plates.map(p => {
      const oy = sec.offset.y, oz = sec.offset.z, ya = p.YA + oy, za = p.ZA + oz, ye = p.YE + oy, ze = p.ZE + oz, dy = ye - ya, dz = ze - za, L = Math.hypot(dy, dz);
      let ny, nz; if (L < 1e-9) { ny = 0; nz = 1; } else { ny = -dz / L; nz = dy / L; }
      const h = p.D / 2;
      return [[ya + ny * h, za + nz * h], [ye + ny * h, ze + nz * h], [ye - ny * h, ze - nz * h], [ya - ny * h, za - nz * h]].map(c => [c[0] / 1000, c[1] / 1000]);
    });
  }
  draw() { this.drawBase(); const g = this.cv.getContext("2d"); this.overlay(g); }
  drawBase() {
    this._snap = []; this._v = null;
    const { g, w: W, h: H } = canvasVorbereiten(this.cv); const M = this.currentModel();
    g.fillStyle = "#f4f6f8"; g.fillRect(0, 0, W, H);
    if (!M || (!M.slns.length && !M.pts.size)) { g.fillStyle = "#777"; g.font = "14px sans-serif"; g.fillText("Noch kein System erkannt.", 16, 28); return; }
    const k = 0.5 * Math.min(W * 0.95, H * 1.3) / this.R * this.cam.zoom, hue = new Map(this.groups.map(x => [x.g, x.hue]));
    const faces = [], lines = [], snp = []; const ext = this.cb.ext.checked;
    for (const s of M.slns) {
      if (this.hidden.has(s.grp)) continue;
      const fr = this.frame(s); if (!fr) continue;
      const [qa, qb = qa] = String(s.qnr).split("."), A = this.secMap.get(qa), B = this.secMap.get(qb) || A;
      lines.push([s.p1, s.p2]);
      snp.push({ w: s.p1, t: "Ende" }, { w: s.p2, t: "Ende" }, { w: [(s.p1[0] + s.p2[0]) / 2, (s.p1[1] + s.p2[1]) / 2, (s.p1[2] + s.p2[2]) / 2], t: "Mitte" });
      if (!ext || !A) continue;
      const ca = this.corners(A), cb = B.plates.length === A.plates.length ? this.corners(B) : ca;
      const at = (c, p) => [p[0] + c[0] * fr.ey[0] + c[1] * fr.ez[0], p[1] + c[0] * fr.ey[1] + c[1] * fr.ez[1], p[2] + c[0] * fr.ey[2] + c[1] * fr.ez[2]];
      ca.forEach((pa, i) => {
        const S = pa.map(c => at(c, s.p1)), T = cb[i].map(c => at(c, s.p2));
        S.forEach(v => snp.push({ w: v, t: "Ecke" })); T.forEach(v => snp.push({ w: v, t: "Ecke" }));
        for (let j = 0; j < 4; j++) faces.push({ q: [S[j], S[(j + 1) % 4], T[(j + 1) % 4], T[j]], h: hue.get(s.grp) });
        faces.push({ q: S, h: hue.get(s.grp) }); faces.push({ q: T, h: hue.get(s.grp) });
      });
    }
    // Gitterboden-freie Darstellung: Flächen sortieren (Painter-Algorithmus)
    const pf = faces.map(f => {
      const p = f.q.map(v => this.scr(v, W, H, k));
      const d = f.q.map(v => [v[0], -v[1], -v[2]]);
      const u = [d[1][0] - d[0][0], d[1][1] - d[0][1], d[1][2] - d[0][2]], v = [d[3][0] - d[0][0], d[3][1] - d[0][1], d[3][2] - d[0][2]];
      let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const nl = Math.hypot(...n) || 1; n = n.map(x => x / nl);
      const r = this.rot(n), sh = 0.45 + 0.55 * Math.abs(r.sx * 0.3 + r.up * 0.7 - r.dep * 0.6) / 0.97;
      return { p, z: p.reduce((a, c) => a + c.z, 0) / p.length, c: `hsl(${f.h},55%,${Math.round(25 + 40 * Math.min(1, sh))}%)` };
    }).sort((a, b) => b.z - a.z);
    g.lineWidth = 0.5; g.strokeStyle = "rgba(0,0,0,.28)";
    for (const f of pf) { g.beginPath(); f.p.forEach((c, i) => i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y)); g.closePath(); g.fillStyle = f.c; g.fill(); g.stroke(); }
    if (!ext || this.cb.achsen.checked || !pf.length) {
      g.lineWidth = ext ? 1 : 1.6; g.strokeStyle = ext ? "rgba(20,20,20,.85)" : "#1f4e79"; if (ext) g.setLineDash([5, 3]);
      g.beginPath(); for (const [a, b] of lines) { const p = this.scr(a, W, H, k), q = this.scr(b, W, H, k); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); } g.stroke(); g.setLineDash([]);
    }
    if (this.cb.pts.checked) {
      for (const q of M.pts.values()) {
        const p = this.scr([q.x, q.y, q.z], W, H, k);
        if (q.fix || q.bez) {
          g.fillStyle = "#c0392b"; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 7, p.y + 13); g.lineTo(p.x + 7, p.y + 13); g.closePath(); g.fill();
          if (q.bez) { g.fillStyle = "#7a1f14"; g.font = "11px sans-serif"; g.fillText(q.bez, p.x + 9, p.y + 12); }
        } else { g.fillStyle = "#555"; g.beginPath(); g.arc(p.x, p.y, 1.8, 0, 7); g.fill(); }
      }
    }
    // Achsentripel (global X, Y, Z; Z zeigt nach unten)
    const o = { x: 48, y: H - 40 }; g.font = "12px sans-serif"; g.lineWidth = 1.5;
    [["X", [1, 0, 0], "#c0392b"], ["Y", [0, 1, 0], "#27ae60"], ["Z", [0, 0, 1], "#2c6fbb"]].forEach(([n, v, c]) => {
      const r = this.rot([v[0], -v[1], -v[2]]); g.strokeStyle = c; g.fillStyle = c; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x + r.sx * 30, o.y - r.up * 30); g.stroke(); g.fillText(n, o.x + r.sx * 36 - 4, o.y - r.up * 36 + 4);
    });
    g.fillStyle = "#666"; g.fillText("Z positiv nach unten", 10, H - 8);
    if (this.cb.pts.checked) for (const q of M.pts.values()) snp.push({ w: [q.x, q.y, q.z], t: "Punkt" });
    this._v = { W, H, k };
    this._snap = snp.map(o => { const p = this.scr(o.w, W, H, k); return { w: o.w, t: o.t, x: p.x, y: p.y }; });
    if (this.ms && this.ms.on) { const bg = this._bg || (this._bg = document.createElement("canvas")); bg.width = this.cv.width; bg.height = this.cv.height; bg.getContext("2d").drawImage(this.cv, 0, 0); }
  }
}
window.systemSeite = null;
