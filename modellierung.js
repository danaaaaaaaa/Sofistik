/**
 * Modellierung: parametrische Bauteilgeometrie als Schalenmodell (wie für ein FE-Modell).
 *
 * Jedes Bauteil wird als ebene Mittelfläche definiert; zusammen mit der zugewiesenen Dicke ergibt sich der Volumenkörper
 * (Mittelfläche ± Dicke/2). Die Mittelflächen reichen bis zur Mittelfläche des Nachbarbauteils; dadurch liegen Teile eines
 * Bauteils im Volumen des Nachbarn. Jede Mittelfläche wird deshalb in
 *   - freie Bereiche (Gruppe „<Bauteil>“) und
 *   - Überlappungsbereiche (Gruppe „<Bauteil> Überlappungsbereich“)
 * zerlegt. Beide Gruppen sind einzeln ein- und ausblendbar.
 *
 * Reihenfolge: Vek/Poly2 (Hilfen) → Schale (Bauteil) → Bauwerk (Zerlegung, Knoten, Körper) → Widerlager/Rahmenbauwerk (Parameter → Schalen)
 * → ModellZeichnung/Modell3D (Darstellung) → ModellSeite (Oberfläche) mit den Reitern Widerlager und Rahmen.
 */

/** Kleine Vektorhilfen für 3D-Vektoren [x, y, z] */
class Vek {
  static dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  static cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  static add(a, b, f = 1) { return [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]]; }
  static mul(a, f) { return [a[0] * f, a[1] * f, a[2] * f]; }
}

/** Werkzeuge für konvexe Polygone in Ebenenkoordinaten [[s, v], …] (gegen den Uhrzeigersinn) */
class Poly2 {
  static EPS = 1e-9;
  /** Fläche (positiv bei Umlauf gegen den Uhrzeigersinn) */
  static flaeche(p) {
    let a = 0;
    p.forEach(([s1, v1], i) => { const [s2, v2] = p[(i + 1) % p.length]; a += s1 * v2 - s2 * v1; });
    return a / 2;
  }

  /** Behält den Teil mit a·s + b·v ≤ c (Sutherland-Hodgman für konvexe Polygone). */
  static clip(p, a, b, c) {
    const out = [], e = Poly2.EPS;
    p.forEach((P, i) => {
      const Q = p[(i + 1) % p.length], fp = a * P[0] + b * P[1] - c, fq = a * Q[0] + b * Q[1] - c;
      if (fp <= e) out.push(P);
      if ((fp < -e && fq > e) || (fp > e && fq < -e)) { const t = fp / (fp - fq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
    });
    return out;
  }

  /** Zieht den konvexen Bereich {a·s + b·v ≤ c für alle hs} ab. @returns {{aussen: Array, innen: Array|null}} (konvexe Teilpolygone) */
  static abziehen(p, hs) {
    const aussen = []; let rest = p;
    for (const [a, b, c] of hs) {
      const aus = Poly2.clip(rest, -a, -b, -c);
      if (aus.length >= 3 && Poly2.flaeche(aus) > 1e-7) aussen.push(aus);
      rest = Poly2.clip(rest, a, b, c);
      if (rest.length < 3 || Poly2.flaeche(rest) < 1e-7) return { aussen, innen: null };
    }
    return { aussen, innen: rest };
  }
}

/**
 * Ein Bauteil als ebene Schale: Mittelfläche (konvexes Polygon in der Ebene O + s·eS + v·eV) mit Dicke t.
 * Der Volumenkörper liegt symmetrisch ± t/2 zur Mittelfläche.
 */
class Schale {
  /**
   * @param {string} name Bauteilname (= Gruppenname)
   * @param {number} t Dicke
   * @param {number[]} O Ursprung der Ebene, @param {number[]} eS erste und @param {number[]} eV zweite Achse (Einheitsvektoren)
   * @param {Array<[number,number]>} poly Eckpunkte (s, v) gegen den Uhrzeigersinn
   * @param {{grund?:boolean}} o grund: Gründungsbauteil (zuerst zeichnen). Alle Stirnflächen stehen rechtwinklig zur
   *   Mittelfläche, Bauteilenden also immer rechtwinklig zur Bauteilrichtung (wie in SOFiSTiK).
   */
  constructor(name, t, O, eS, eV, poly, o = {}) {
    Object.assign(this, { name, t, O, eS, eV, poly, grund: !!o.grund, teile: o.teile || null });
    this.n = Vek.cross(eS, eV);
  }

  /** Konvexe Teilkörper (o.teile: Zerlegung einer nicht konvexen Fläche, z. B. abgetreppte Bodenplatte); sonst die Schale selbst */
  konvexe() { return this.teile ? this.teile.map(p => new Schale(this.name, this.t, this.O, this.eS, this.eV, p, { grund: this.grund })) : [this]; }

  /** Raumpunkt zu den Ebenenkoordinaten (s, v) */
  punkt(s, v) { return Vek.add(Vek.add(this.O, this.eS, s), this.eV, v); }

  /** Begrenzungsebenen des Volumenkörpers als {N, d}: N·x ≤ d */
  halbraeume() {
    const hs = [{ N: this.n, d: Vek.dot(this.n, this.O) + this.t / 2 }, { N: Vek.mul(this.n, -1), d: -Vek.dot(this.n, this.O) + this.t / 2 }];
    this.poly.forEach(([s1, v1], i) => {
      const [s2, v2] = this.poly[(i + 1) % this.poly.length], ds = s2 - s1, dv = v2 - v1, l = Math.hypot(ds, dv) || 1;
      const N = Vek.add(Vek.mul(this.eS, dv / l), this.eV, -ds / l);      // nach außen gerichtete Normale der Kante
      hs.push({ N, d: Vek.dot(N, this.punkt(s1, v1)) });
    });
    return hs;
  }

  /**
   * Unter- und Oberseite des Volumenkörpers eines Flächenstücks (poly in s, v): Jede Ecke ist der Schnitt der Deckebene (±t/2)
   * mit den rechtwinklig zur Mittelfläche stehenden Seitenebenen der beiden angrenzenden Kanten.
   * @returns {{unten:number[][], oben:number[][]}}
   */
  ring(poly) {
    const k = poly.length, nO = Vek.dot(this.n, this.O);
    const seite = (P, Q) => {
      const ds = Q[0] - P[0], dv = Q[1] - P[1], l = Math.hypot(ds, dv) || 1;
      const N = Vek.add(Vek.mul(this.eS, dv / l), this.eV, -ds / l);
      return { N, d: Vek.dot(N, this.punkt(P[0], P[1])) };
    };
    const ebenen = poly.map((P, i) => seite(P, poly[(i + 1) % k]));
    const schnitt = (a, b, c) => {                                       // Schnittpunkt dreier Ebenen N·x = d
      const det = Vek.dot(a.N, Vek.cross(b.N, c.N));
      if (Math.abs(det) < 1e-9) return null;
      return Vek.mul(Vek.add(Vek.add(Vek.mul(Vek.cross(b.N, c.N), a.d), Vek.cross(c.N, a.N), b.d), Vek.cross(a.N, b.N), c.d), 1 / det);
    };
    const lage = f => poly.map((P, i) => schnitt(ebenen[(i + k - 1) % k], ebenen[i], { N: this.n, d: nO + f * this.t / 2 })
      || Vek.add(this.punkt(P[0], P[1]), this.n, f * this.t / 2));          // gleichgerichtete Nachbarkanten: rechtwinklig versetzen
    return { unten: lage(-1), oben: lage(1) };
  }

  /** Volumenkörper von `b` geschnitten mit der Ebene dieser Schale als Halbebenen [a, b, c] (a·s + b·v ≤ c); null: kein Schnitt */
  schnittMit(b) {
    const hs = [];
    for (const { N, d } of b.halbraeume()) {
      const a = Vek.dot(N, this.eS), bb = Vek.dot(N, this.eV), c = d - Vek.dot(N, this.O), l = Math.hypot(a, bb);
      if (l < 1e-9) { if (c < -1e-9) return null; continue; }          // parallel zur Ebene: entweder ganz innen oder ganz außen
      hs.push([a / l, bb / l, c / l]);
    }
    return hs;
  }

  /**
   * Zerlegt die Mittelfläche in freie Bereiche und Überlappungsbereiche mit den anderen Schalen.
   * @returns {Array<{poly:Array, ueb:boolean, mit:string|null}>}
   */
  zerlegen(alle) {
    let teile = (this.teile || [this.poly]).map(poly => ({ poly, ueb: false, mit: null }));
    for (const b of alle.filter(x => x !== this).flatMap(x => x.konvexe())) {
      const hs = this.schnittMit(b);
      if (!hs) continue;
      const neu = [];
      for (const tl of teile) {
        if (tl.ueb) { neu.push(tl); continue; }
        const { aussen, innen } = Poly2.abziehen(tl.poly, hs);
        aussen.forEach(q => neu.push({ poly: q, ueb: false, mit: null }));
        if (innen) neu.push({ poly: innen, ueb: true, mit: b.name });
      }
      teile = neu;
    }
    return teile;
  }
}

/** Auswertung einer Schalenliste: Zerlegung, Knoten, Flächen, Volumenkörper, Gruppen und Kennwerte. */
class Bauwerk {
  static FARBEN = { Bodenplatte: "#7f8c8d", Widerlagerwand: "#1f4e79", Kammerwand: "#2e86c1", "Flügelwand +Y": "#d35400", "Flügelwand −Y": "#c0392b",
    "Widerlagerwand −Y": "#1f4e79", "Widerlagerwand +Y": "#34699a", "Kammerwand −Y": "#2e86c1", "Kammerwand +Y": "#5dade2",
    Sohlplatte: "#7f8c8d", "Fundament links": "#7f8c8d", "Fundament rechts": "#95a5a6", "Wand links": "#1f4e79", "Wand rechts": "#2e86c1", Decke: "#d35400" };
  static UEB_FARBE = "#f39c12";
  /** Gruppennummer je Bauteil (frei); die Überlappungsbereiche erhalten die Nummer + 10 (z. B. 12 → 22) */
  static GRUPPENNR = { Decke: 11, Widerlagerwand: 12, "Wand links": 12, Kammerwand: 13, "Wand rechts": 13, Bodenplatte: 14, Sohlplatte: 14,
    "Fundament links": 14, "Fundament rechts": 15, "Flügelwand +Y": 16, "Flügelwand −Y": 17,
    "Widerlagerwand −Y": 12, "Kammerwand −Y": 13, "Widerlagerwand +Y": 18, "Kammerwand +Y": 19 };
  static UEB_OFFSET = 10;

  /**
   * @param {Schale[]} schalen
   * @param {{flip:boolean, zRef:number, nummern:Object<string,number>, fort:boolean, gamma:number, hinweise:string[]}} o
   *   flip: X-Achse spiegeln; zRef: Versatz in Z; nummern: Basisnummer je Bauteil (100, 200, …); fort: fortlaufend nummerieren
   */
  static auswerten(schalen, o) {
    const T = p => [o.flip ? -p[0] : p[0], p[1], p[2] + o.zRef];                 // Raumpunkt → Ausgabekoordinaten
    const Tn = n => [o.flip ? -n[0] : n[0], n[1], n[2]];                          // Normale
    const bauteile = [], koerper = [], gruppen = [];
    let nPkt = 1, nFl = 1;
    const knotenGlobal = new Map(), alleKnoten = [];                            // gleiche Punkte aller Bauteile erhalten dieselbe Nummer
    const zerlegt = schalen.map(sc => sc.zerlegen(schalen).sort((a, b) => a.ueb - b.ueb));
    // alle Eckpunkte des Modells (Ausgabekoordinaten): Auf Randkanten liegende Punkte werden dort als Knoten eingefügt
    const eckpunkte = zerlegt.flatMap((teile, i) => teile.flatMap(tl => tl.poly.map(([s, v]) => T(schalen[i].punkt(s, v)))));
    eckpunkte.push(...(o.zusatz || []).map(T));                                   // zusätzliche Punkte auf Rändern (z. B. unter Lagern)
    // Starr gekoppelte Wandenden: Teilungspunkte gegenseitig übertragen, damit beide Kanten gleich unterteilte Linien erhalten
    const lot = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
    const kopplungen = (o.kopplung || []).map(k => ({ a: k.a, b: k.b, pa: T(k.pa), pb: T(k.pb) }));
    for (const k of kopplungen) for (const p of eckpunkte.slice()) {
      if (lot(p, k.pa)) eckpunkte.push([k.pb[0], k.pb[1], p[2]]); else if (lot(p, k.pb)) eckpunkte.push([k.pa[0], k.pa[1], p[2]]);
    }
    schalen.forEach((sc, k) => {
      const basis = o.nummern[sc.name] !== undefined ? o.nummern[sc.name] : 100 * (k + 1), farbe = Bauwerk.FARBEN[sc.name] || "#777";
      const teile = zerlegt[k];
      const knoten = [];                                                           // neue Knoten dieses Bauteils
      const nr0 = o.fort ? nPkt : basis + 1, fnr0 = o.fort ? nFl : basis + 1;
      const knotenNr = p => {                                                      // Punkt global eindeutig: an gleicher Stelle gilt die Nummer des ersten Bauteils
        const nah = alleKnoten.find(q => Math.hypot(q.x - p[0], q.y - p[1], q.z - p[2]) < 0.03);   // Punkte bis 3 cm auseinander sind ein Knoten (Vernetzungstoleranz)
        if (nah) return nah.nr;
        const q = { nr: nr0 + knoten.length, x: p[0], y: p[1], z: p[2] }; knoten.push(q); alleKnoten.push(q);
        return q.nr;
      };
      const grp = Bauwerk.GRUPPENNR[sc.name] || basis / 10, flaechen = [];
      let aFrei = 0, aUeb = 0;
      teile.forEach((tl, i) => {
        const pts = tl.poly.map(([s, v]) => T(sc.punkt(s, v))), A = Math.abs(Poly2.flaeche(tl.poly));
        const gname = tl.ueb ? `${sc.name} Überlappungsbereich` : sc.name;
        flaechen.push({ nr: fnr0 + i, pn: Bauwerk._ohneDoppelte(Bauwerk._randpunkte(pts, eckpunkte).map(knotenNr)), ueb: tl.ueb, mit: tl.mit, A, gruppe: gname, grp: tl.ueb ? grp + Bauwerk.UEB_OFFSET : grp, t: sc.t });
        if (tl.ueb) aUeb += A; else aFrei += A;
        const ring = sc.ring(tl.poly);
        koerper.push(Bauwerk._koerper(pts, ring.unten.map(T), ring.oben.map(T), Tn(sc.n), gname, tl.ueb, sc.grund, farbe));
      });
      nPkt += knoten.length; nFl += flaechen.length;
      bauteile.push({ name: sc.name, t: sc.t, farbe, grp, punkte: knoten, flaechen, aFrei, aUeb });
      gruppen.push({ name: sc.name, nr: grp, farbe, ueb: false });
      if (aUeb > 1e-7) gruppen.push({ name: `${sc.name} Überlappungsbereich`, nr: grp + Bauwerk.UEB_OFFSET, farbe: Bauwerk.UEB_FARBE, ueb: true });
    });
    const v = bauteile.reduce((s, b) => s + (b.aFrei + b.aUeb) * b.t, 0), vUeb = bauteile.reduce((s, b) => s + b.aUeb * b.t, 0);
    for (const k of kopplungen) {                                                 // Höhenbereich der gekoppelten Kante
      const ids = new Set(bauteile.find(b => b.name === k.a).flaechen.flatMap(f => f.pn)); const zs = alleKnoten.filter(p => ids.has(p.nr) && Math.hypot(p.x - k.pa[0], p.y - k.pa[1]) < 0.035).map(p => p.z);
      k.z0 = Math.min(...zs); k.z1 = Math.max(...zs);
    }
    return { bauteile, koerper, gruppen, kopplungen, knoten: alleKnoten, hinweise: o.hinweise, v, vUeb, g: v * o.gamma };
  }

  /**
   * Umrandung für die FE-Eingabe: Jede Randkante wird an allen Modellpunkten geteilt, die auf ihr liegen (auch an Punkten
   * anderer Bauteile). So enden Linien benachbarter Flächen immer in gemeinsamen Punkten (keine T-Anschlüsse, keine
   * teilweise überlappenden Linien); doppelte Punkte werden entfernt.
   * @param {number[][]} pts Eckpunkte der Fläche, @param {number[][]} alle alle Eckpunkte des Modells
   * @returns {number[][]} Umrandungspunkte in unveränderter Umlaufrichtung
   */
  /** Aufeinanderfolgende doppelte Eckpunkte (auch am Umlauf) entfernen */
  static _ohneDoppelte(ids) {
    const out = [];
    for (const n of ids) if (out.length === 0 || out[out.length - 1] !== n) out.push(n);
    while (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
    return out;
  }

  static _randpunkte(pts, alle) {
    const TOL = 1e-6, out = [], gleich = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < TOL;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], e = Vek.add(q, p, -1), l2 = Vek.dot(e, e);
      out.push(p);
      if (l2 < TOL * TOL) return;
      const auf = [];
      for (const c of alle) {
        const t = Vek.dot(Vek.add(c, p, -1), e) / l2;                              // Lage entlang der Kante (0 … 1)
        if (t * Math.sqrt(l2) < TOL || (1 - t) * Math.sqrt(l2) < TOL) continue;    // Endpunkte nicht erneut einfügen
        if (gleich(c, Vek.add(p, e, t))) auf.push({ t, c });
      }
      auf.sort((a, b) => a.t - b.t).forEach(a => { if (!gleich(a.c, out[out.length - 1])) out.push(a.c); });
    });
    return out.filter((p, i) => !gleich(p, out[(i + out.length - 1) % out.length]));   // aufeinanderfolgende Duplikate entfernen
  }

  /**
   * Volumenkörper eines Flächenstücks: Ring unten (−t/2) und oben (+t/2) aus Schale.ring (Seitenflächen ggf. schräg);
   * Flächen mit nach außen zeigender Normale.
   */
  static _koerper(pts, unten, oben, n, gruppe, ueb, grund, farbe) {
    const k = pts.length, c = [0, 1, 2].map(i => [...unten, ...oben].reduce((a, p) => a + p[i], 0) / (2 * k));
    const flaechen = [{ idx: [...Array(k).keys()], n: Vek.mul(n, -1) }, { idx: [...Array(k).keys()].map(i => i + k), n }];
    pts.forEach((p, i) => {
      const j = (i + 1) % k, h = Vek.add(oben[i], unten[i], -1);
      let N = Vek.cross(Vek.add(unten[j], unten[i], -1), h), l = Math.hypot(...N);
      if (l < 1e-12) { N = Vek.cross(Vek.add(oben[j], oben[i], -1), h); l = Math.hypot(...N); }
      if (l < 1e-12) return;
      N = Vek.mul(N, 1 / l);
      const mitte = Vek.add(Vek.mul(Vek.add(unten[i], oben[j]), 0.5), c, -1);
      if (Vek.dot(N, mitte) < 0) N = Vek.mul(N, -1);
      flaechen.push({ idx: [i, j, j + k, i + k], n: N });
    });
    return { punkte: [...unten, ...oben], flaechen, mitte: pts, gruppe, ueb, grund, farbe: ueb ? Bauwerk.UEB_FARBE : farbe };
  }

  /** Rechteck als Polygon (s, v) gegen den Uhrzeigersinn */
  static rechteck(s0, s1, v0, v1) { return [[s0, v0], [s1, v0], [s1, v1], [s0, v1]]; }

  /**
   * Maßkette für die 3D-Ansicht anlegen. Die Maßlinie liegt parallel zur Kette, um `reihe` Abstände in Richtung r neben dem
   * äußersten Punkt (pts und extra); die Hilfslinien beginnen an den Bauteilpunkten.
   * @param {Array} masse Zielliste, @param {number[][]} pts Punkte entlang der Kette (Modellsystem), @param {number[]} r Versatzrichtung (Einheitsvektor)
   * @param {string} gruppe "grundriss" | "hoehe" | "bauteil", @param {Array<[string,string|null]>} abschnitte [Bezeichnung, Eingabefeld] je Abschnitt
   * @param {[string,string|null]|null} gesamt Gesamtmaß in der zweiten Reihe (nur bei mehr als einem Abschnitt), @param {number[][]} extra weitere Punkte für die Lage der Maßlinie
   */
  static kette(masse, pts, r, gruppe, abschnitte, gesamt = null, extra = []) {
    const q = [...pts, ...extra].reduce((best, p) => (Vek.dot(p, r) > Vek.dot(best, r) ? p : best));
    for (let i = 0; i + 1 < pts.length; i++)
      masse.push({ typ: "linie", a: pts[i], b: pts[i + 1], q, r, reihe: 1, gruppe, name: abschnitte[i][0], feld: abschnitte[i][1] });
    if (gesamt && pts.length > 2) masse.push({ typ: "linie", a: pts[0], b: pts[pts.length - 1], q, r, reihe: 2, gruppe, name: gesamt[0], feld: gesamt[1] });
  }

  /** Maße in Ausgabekoordinaten übertragen (wie die Punkte: X ggf. gespiegelt, Z um zRef verschoben). */
  static masseAusgeben(masse, flip, zRef) {
    const T = p => [flip ? -p[0] : p[0], p[1], p[2] + zRef], Tn = n => [flip ? -n[0] : n[0], n[1], n[2]];
    return masse.map(ms => ms.typ === "winkel" ? { ...ms, c: T(ms.c), e1: Tn(ms.e1), e2: Tn(ms.e2) }
      : { ...ms, a: T(ms.a), b: T(ms.b), q: T(ms.q), r: Tn(ms.r) });
  }
}

/**
 * Betonwiderlager: Bodenplatte, Widerlagerwand, Kammerwand, Flügelwände als Schalen.
 *
 * Schiefwinkligkeit: Die Bauteile werden im wandbezogenen System (u senkrecht zur Wand, v entlang der Wandachse) aufgebaut
 * und anschließend um die Z-Achse in das Modellsystem gedreht (X = Brückenachse, +X zur Hinterfüllung). Der Kreuzungswinkel α
 * ist der Winkel zwischen Brückenachse und Wandachse (100 gon bzw. 90° = rechtwinklig). Die Wandachse ist um φ = 90° − α
 * gegen die Y-Achse verdreht; bei α < 100 gon liegt das Wandende bei +Y weiter in +X (zur Hinterfüllung).
 * Dicken und Abstände (Vorsprung, Länge hinter der Wand, Lage der Kammerwand, Beginn der Flügel) gelten senkrecht zur Wand,
 * Breiten entlang der Wandachse. Ursprung: Schnittpunkt der Wandvorderseite mit der Brückenachse.
 */
class Widerlager {
  /** Kreuzungswinkel in Grad aus Eingabe und Einheit; leeres Feld = rechtwinklig. */
  static kreuzungswinkelGrad(m) {
    const gon = m.swEinh !== "grad";
    if (!Number.isFinite(m.swW)) return 90;
    return gon ? m.swW * 0.9 : m.swW;
  }

  /** Punkt (x, y) im konvexen Polygon (gegen den Uhrzeigersinn)? */
  static _imPolygon(p, poly, tol = 1e-9) {
    return poly.every((a, i) => {
      const b = poly[(i + 1) % poly.length];
      return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -tol;
    });
  }

  /** Lagerliste „y; y; …“, je Lager optional „y/Abstand von der Wandvorderseite“ (Dezimalkomma oder -punkt). */
  static lagerListe(text) {
    const zahlVon = t => (t === undefined || t.trim() === "" ? NaN : Number(t.trim().replace(",", ".").replace("−", "-")));
    return String(text || "").split(";").map(t => t.trim()).filter(Boolean).map(t => {
      const teil = t.split("/");
      return { text: t, y: zahlVon(teil[0]), a: zahlVon(teil[1]), falsch: teil.length > 2 || !Number.isFinite(zahlVon(teil[0])) || (teil.length === 2 && !Number.isFinite(zahlVon(teil[1]))) };
    });
  }

  static berechne(m) {
    const ueber = m.bpModus === "ueberstand";                                    // Bodenplatte aus Überständen über die aufgehenden Bauteile
    const pflicht = ueber ? ["bpD", "wwT", "wwH", "wwB"] : ["bpD", "bpLv", "bpLh", "wwT", "wwH", "wwB", ...(m.bpMittig ? ["bpB"] : [])];
    if (pflicht.some(k => !(m[k] > 0))) return { fehler: "Bodenplatte und Widerlagerwand: alle Maße müssen größer als 0 sein." };
    if (ueber && !["bpUeS", "bpUeV", "bpUeH"].every(k => m[k] >= 0)) return { fehler: "Bodenplatte: Überstände seitlich, vorne und hinten ≥ 0 eingeben." };
    if (!ueber && !m.bpMittig && !["bpRandM", "bpRandP"].every(k => m[k] >= 0)) return { fehler: "Bodenplatte: Randüberstände –Y und +Y ≥ 0 eingeben." };
    if (!(m.gamma > 0)) return { fehler: "Wichte des Betons muss größer als 0 sein." };
    const hinweise = [], info = [], dF = m.bpD, tw = m.wwT, hw = m.wwH, bw = m.wwB, R = Bauwerk.rechteck;

    // Schiefwinkligkeit: Drehung des wandbezogenen Systems (u, v, z) in das Modellsystem (x, y, z)
    const alpha = Widerlager.kreuzungswinkelGrad(m);
    if (!(alpha >= 10 && alpha <= 170)) return { fehler: "Schiefwinkligkeit: Kreuzungswinkel zwischen 10° und 170° (11,11 … 188,89 gon) eingeben." };
    const phi = (90 - alpha) * Math.PI / 180, cp = Math.cos(phi), sp = Math.sin(phi), schief = Math.abs(phi) > 1e-12;
    const nW = [cp, -sp, 0], qW = [sp, cp, 0];                                   // Wandnormale (zur Hinterfüllung) und Wandachse
    const G = v => [v[0] * nW[0] + v[1] * qW[0], v[0] * nW[1] + v[1] * qW[1], v[2]];  // wandbezogen → Modellsystem
    const GX = (v, sv) => Vek.add(G(v), sv);                                     // wie G, zusätzlich um den Versatzvektor sv (Modellsystem) verschoben
    const neu = (name, t, O, eS, eV, poly, dx = [0, 0, 0]) => Object.assign(new Schale(name, t, GX(O, dx), G(eS), G(eV), poly), { dx });
    if (schief && Math.abs(phi) > 45 * Math.PI / 180 + 1e-9) hinweise.push(`Starke Schiefwinkligkeit (Abweichung vom rechten Winkel ${fmt(Math.abs(phi) * 180 / Math.PI, 1)}°) – Geometrie und Anschlüsse prüfen.`);

    // Wandenden: Alle Stirnflächen stehen rechtwinklig zur jeweiligen Wandrichtung (wie in SOFiSTiK), auch bei Schiefwinkligkeit.
    // Liegt ein Flügel an, endet die Mittelfläche von Widerlager- und Kammerwand an der Schnittlinie mit der Mittelfläche des
    // Flügels (rechtwinklig abgeschlossen, nicht entlang des Flügels geschnitten); ohne Flügel gilt die eingegebene Wandbreite.
    const ende = { 1: null, "-1": null }, xA0 = Number.isFinite(m.fwX) ? m.fwX : tw;
    if (m.fwAn !== "keine" && Number.isFinite(m.fwW) && m.fwW >= 0 && m.fwW < 90 && m.fwT > 0) {
      for (const s of m.fwAn === "beide" ? [1, -1] : [m.fwAn === "plus" ? 1 : -1]) {
        const th = s * m.fwW * Math.PI / 180 + phi, du = Math.cos(th), dv = Math.sin(th);
        if (du < 0.05) continue;
        const nin = [s * dv, -s * du], M = [xA0 + m.fwT / 2 * nin[0], s * bw / 2 + m.fwT / 2 * nin[1]];   // Punkt der Flügelmittellinie
        ende[s] = u => M[1] + (u - M[0]) * dv / du;                               // v-Lage der Flügelmittelfläche bei u
      }
    }
    // v-Lage des Wandendes einer Wand mit Mittelebene u (wandbezogen)
    const vEnde = (s, u) => (ende[s] ? ende[s](u) : s * bw / 2);

    // Versatz: Widerlager- und Kammerwand bestehen aus zwei Abschnitten (−Y und +Y). Der +Y-Abschnitt ist mit seinem Flügel und
    // seinem Teil der Bodenplatte um vsE parallel zur Brückenachse verschoben (positiv: zur Hinterfüllung). Die Versatzachse
    // liegt parallel zur Brückenachse bei y = yV; dort enden beide Mittelflächen der Widerlagerwand (Wandstelle v0).
    if (m.vsAn && !Number.isFinite(m.vsE)) return { fehler: "Versatz: Versatzmaß eingeben." };
    const versatz = !!m.vsAn && Math.abs(m.vsE) > 1e-6, vsE = versatz ? m.vsE : 0, vsWinkel = m.vsRicht === "winkel";
    // Versatzvektor (Modellsystem): rechtwinklig zur Wandachse (= Wandnormale, positiv zur Hinterfüllung) oder parallel zur Brückenachse
    const vsV = versatz ? (vsWinkel ? [vsE * cp, -vsE * sp, 0] : [vsE, 0, 0]) : [0, 0, 0];
    const yV = Number.isFinite(m.vsY) ? m.vsY : 0, lV = Number.isFinite(m.vsL) ? m.vsL : 0, v0 = vsWinkel ? lV : (yV + tw / 2 * sp) / cp;   // v0: Lage der Versatzachse an der Wand (wandbezogen)
    const xmK = m.kwBue ? tw - m.kwT / 2 : Number.isFinite(m.kwX) ? m.kwX : tw / 2;   // Mittelebene der Kammerwand
    if (versatz && (m.kwAn === "ja" ? [tw / 2, xmK] : [tw / 2]).some(u => !(v0 > vEnde(-1, u) + 0.01 && v0 < vEnde(1, u) - 0.01)))
      return { fehler: "Versatz: Die Versatzachse muss zwischen den beiden Wandenden liegen." };
    const abschnitte = versatz ? [{ n: " −Y", dx: [0, 0, 0], s: -1 }, { n: " +Y", dx: vsV, s: 1 }] : [{ n: "", dx: [0, 0, 0], s: 0 }];
    const vVon = (t, u) => (t.s === 1 ? v0 : vEnde(-1, u)), vBis = (t, u) => (t.s === -1 ? v0 : vEnde(1, u));

    const S = [];                                                                 // aufgehende Bauteile; die Bodenplatte wird am Ende vorangestellt
    // Widerlagerwand: Mittelebene u = t/2, von der Mittelfläche der Bodenplatte bis zur Oberkante; Wandenden rechtwinklig zur Wandachse
    for (const t of abschnitte)
      S.push(neu("Widerlagerwand" + t.n, tw, [tw / 2, 0, 0], [0, 1, 0], [0, 0, 1], R(vVon(t, tw / 2), vBis(t, tw / 2), dF / 2, dF + hw), t.dx));

    if (m.kwAn === "ja") {
      if (!(m.kwT > 0 && m.kwH > 0)) return { fehler: "Kammerwand: Dicke und Höhe müssen größer als 0 sein." };
      // Mittelebene: bündig = Rückseite der Kammerwand in der Rückseite der Widerlagerwand (u = tw); sonst eingegeben; leer: Wandmitte
      const xm = xmK;
      for (const t of abschnitte)
        S.push(neu("Kammerwand" + t.n, m.kwT, [xm, 0, 0], [0, 1, 0], [0, 0, 1], R(vVon(t, xm), vBis(t, xm), dF + hw, dF + hw + m.kwH), t.dx));
      if (xm - m.kwT / 2 < -1e-9 || xm + m.kwT / 2 > tw + 1e-9) hinweise.push("Die Kammerwand liegt nicht vollständig auf der Widerlagerwand.");
      if (Math.abs(xm - tw / 2) > 1e-9) hinweise.push(`Die Mittelebene der Kammerwand ist um ${fmt(xm - tw / 2, 3)} m gegen die der Widerlagerwand versetzt – die Kammerwand wird am Wandkopf starr angekoppelt (SPTP KF).`);
    }

    // Starre Kopplung der Wandenden in der Versatzachse (SLNS), je Wand die Endkanten beider Abschnitte
    const kopplung = [];
    if (versatz) {
      const paar = (name, u) => kopplung.push({ a: `${name} −Y`, b: `${name} +Y`, pa: GX([u, v0, 0], [0, 0, 0]), pb: GX([u, v0, 0], vsV) });
      paar("Widerlagerwand", tw / 2);
      if (m.kwAn === "ja") paar("Kammerwand", xmK);
      const luecke = (vsV[0] * qW[0] + vsV[1] * qW[1]) * tw, hoehe = hw + (m.kwAn === "ja" ? m.kwH * m.kwT / tw : 0);   // Keil ohne Beton: Versatzanteil in Wandrichtung
      info.push(vsWinkel
        ? `Versatz: Abschnitt +Y um ${fmt(vsE, 3)} m rechtwinklig zur Wandachse verschoben (positiv = zur Hinterfüllung); die Wandenden stoßen in der Versatzachse ohne Lücke aneinander und sind dort starr gekoppelt.`
        : `Versatz: Abschnitt +Y um ${fmt(vsE, 3)} m parallel zur Brückenachse verschoben (positiv = zur Hinterfüllung), Versatzachse bei y = ${fmt(yV, 3)} m; die Wandenden sind dort starr gekoppelt.`);
      if (luecke > 1e-6) hinweise.push(`Versatz: Der Beton zwischen den beiden Wandenden (rd. ${fmt(luecke * hoehe, 2)} m³ über OK Bodenplatte) ist im Schalenmodell nicht enthalten; das Gewicht ggf. als Last ergänzen.`);
      if (luecke < -1e-6) hinweise.push(`Versatz: Die beiden Wandabschnitte überlappen sich in Wandrichtung um ${fmt(Math.abs(luecke / tw), 3)} m; Lage und Vorzeichen des Versatzes prüfen.`);
    }

    // Lagerpunkte auf OK Widerlagerwand: Wandpunkt auf der Mittelfläche (Netzpunkt) und bei Ausmitte ein eigener, starr angeschlossener Punkt
    const lager = [], liste = Widerlager.lagerListe(m.lagY);
    for (const [i, l] of liste.entries()) {
      if (l.falsch) return { fehler: `Lagerpunkte: „${String(l.text).replace(/[<>&]/g, "")}“ ist nicht lesbar. Schreibweise: y; y; … oder y/Abstand.` };
      const a = Number.isFinite(l.a) ? l.a : Number.isFinite(m.lagA) ? m.lagA : tw / 2, v = (l.y + a * sp) / cp;
      const t = versatz ? abschnitte[v <= v0 ? 0 : 1] : abschnitte[0];
      if (a < -1e-9 || a > tw + 1e-9) return { fehler: `Lagerpunkt ${i + 1}: Der Abstand von der Wandvorderseite muss zwischen 0 und der Wanddicke liegen.` };
      if (v < vVon(t, tw / 2) - 1e-9 || v > vBis(t, tw / 2) + 1e-9) return { fehler: `Lagerpunkt ${i + 1}: y = ${fmt(l.y, 3)} m liegt außerhalb der Widerlagerwand.` };
      lager.push({ name: `Lager ${i + 1}`, wand: "Widerlagerwand" + t.n, p: GX([a, v, dF + hw], t.dx), w: GX([tw / 2, v, dF + hw], t.dx), a });
    }

    const fluegelMasse = [];                                                      // Flügelgeometrie (wandbezogen) für die Maßketten
    const fluegelEnden = [];                                                      // Eckpunkte der freien Flügelenden (Prüfung gegen die Bodenplatte)
    if (m.fwAn !== "keine") {
      if (!(m.fwL > 0 && m.fwT > 0 && m.fwH1 > 0 && m.fwH2 >= 0)) return { fehler: "Flügelwand: Länge, Dicke und Höhe am Anschluss müssen größer als 0 sein, die Endhöhe ≥ 0." };
      if (m.fwAn === "beide" && Number.isFinite(m.fwLm) && !(m.fwLm > 0)) return { fehler: "Flügelwand −Y: Die Länge muss größer als 0 sein." };
      if (!(m.fwW >= 0 && m.fwW < 90)) return { fehler: "Flügelwand: Winkel zwischen 0° und 90° eingeben." };
      const xA = Number.isFinite(m.fwX) ? m.fwX : tw, a = m.fwW * Math.PI / 180, tf = m.fwT;
      const dPhi = phi;                                                           // Flügelwinkel bezogen auf die Brückenachse (0° = parallel)
      for (const s of m.fwAn === "beide" ? [1, -1] : [m.fwAn === "plus" ? 1 : -1]) {
        const name = `Flügelwand ${s > 0 ? "+Y" : "−Y"}`, th = s * a + dPhi;       // Richtung im wandbezogenen System
        if (Math.cos(th) < 0.05) return { fehler: `${name}: Die Flügelrichtung verläuft nahezu parallel zur Wand oder nach vorn (Winkel zur Wandnormalen ${fmt(Math.abs(th) * 180 / Math.PI, 1)}°). Flügelwinkel oder Kreuzungswinkel ändern.` };
        const d = [Math.cos(th), Math.sin(th), 0], nin = [s * Math.sin(th), -s * Math.cos(th), 0];  // Richtung und Normale zur Mitte hin
        const M0 = [xA + tf / 2 * nin[0], s * bw / 2 + tf / 2 * nin[1], 0];                         // Mittellinie: Außenkante an der Wandecke um t/2 nach innen
        const sEx = (tw / 2 - M0[0]) / d[0], nahe = Math.abs(sEx) < 0.05;   // Flügelanfang liegt (nahe) auf der Wandmitte
        const s0 = nahe ? sEx : Math.min(0, sEx);                              // Beginn an der Mittelebene der Widerlagerwand
        const b = dF / 2, h1 = dF + m.fwH1, h2 = dF + m.fwH2, dx = s > 0 ? vsV : [0, 0, 0];                 // Flügel +Y gehört zum versetzten Abschnitt
        const bu1 = Number.isFinite(m.fwUAn) ? dF + m.fwUAn : b, bu2 = Number.isFinite(m.fwUEnde) ? dF + m.fwUEnde : b;   // Unterkante am Anschluss bzw. freien Ende (leer: bis Bodenplatte)
        if (bu1 >= h1 || bu2 >= h2) return { fehler: `${name}: Die Unterkante muss unter der Oberkante des Flügels liegen.` };
        const eigen = s < 0 && m.fwAn === "beide" && Number.isFinite(m.fwLm), len = eigen ? m.fwLm : m.fwL;
        const poly = nahe ? [[s0, bu1], [len, bu2], [len, h2], [s0, h1]] : [[s0, bu1], [len, bu2], [len, h2], [0, h1]];
        if (!nahe && s0 < -1e-9) poly.push([s0, h1]);
        S.push(neu(name, tf, M0, d, [0, 0, 1], poly, dx));                        // vorderes Ende rechtwinklig zur Flügelrichtung
        fluegelMasse.push({ name, M0, d, nin, tf, len, dx, bu1, bu2, h1, h2, feld: eigen ? "fwLm" : "fwL" });
        fluegelEnden.push({ name, E: [-1, 1].map(f => GX([M0[0] + len * d[0] + f * tf / 2 * nin[0], M0[1] + len * d[1] + f * tf / 2 * nin[1], 0], dx)) });
      }
    }

    // Bodenplatte: Mittelfläche in halber Dicke; Parallelogramm mit Vorder-/Hinterkante parallel zur Wand und Seitenkanten
    // parallel zur Brückenachse (bei rechtwinkligem Widerlager ein Rechteck).
    //   Maße:       Vorsprung/Länge senkrecht zur Wand ab Wandvorder- bzw. -rückseite; Seitenkanten durch ±B/2 (entlang der Wandachse) an der Wandvorderseite
    //   Überstände: äußere Begrenzung der aufgehenden Bauteile (Volumenkörper im Grundriss) + Überstand seitlich (rechtwinklig
    //               zur Brückenachse), vorne und hinten (senkrecht zur Wand)
    const uvon = p => p[0] * nW[0] + p[1] * nW[1], vvon = p => p[0] * qW[0] + p[1] * qW[1];   // Modellsystem → wandbezogen
    let uV, uH, yMin, yMax;                         // Vorder-/Hinterkante (u) und Seitenkanten (y)
    if (ueber) {
      const fuss = S.flatMap(sc => { const r = sc.ring(sc.poly); return [...r.unten, ...r.oben]; });
      const ys = fuss.map(p => p[1]);                                             // u je Abschnitt ohne Versatz: beide Plattenteile gleich breit
      const us = S.flatMap(sc => { const r = sc.ring(sc.poly); return [...r.unten, ...r.oben].map(p => uvon(Vek.add(p, sc.dx, -1))); });
      uV = Math.min(...us) - m.bpUeV; uH = Math.max(...us) + m.bpUeH;
      yMin = Math.min(...ys) - m.bpUeS; yMax = Math.max(...ys) + m.bpUeS;
    } else if (m.bpMittig) {                                                      // mittig: Breite B, Mitte = Mitte der aufgehenden Bauteile
      uV = -m.bpLv; uH = tw + m.bpLh;
      const ysMitte = S.flatMap(sc => { const r = sc.ring(sc.poly); return [...r.unten, ...r.oben]; }).map(p => p[1]);
      const yc = (Math.min(...ysMitte) + Math.max(...ysMitte)) / 2;
      yMin = yc - m.bpB / 2 * cp; yMax = yc + m.bpB / 2 * cp;
      if (bw > m.bpB + 1e-9) hinweise.push("Die Widerlagerwand ist breiter als die Bodenplatte.");
    } else {                                                                      // nicht mittig: Randüberstände ab den äußeren Kanten der Bauteile
      uV = -m.bpLv; uH = tw + m.bpLh;
      const ys = S.flatMap(sc => { const r = sc.ring(sc.poly); return [...r.unten, ...r.oben]; }).map(p => p[1]);
      yMin = Math.min(...ys) - m.bpRandM; yMax = Math.max(...ys) + m.bpRandP;
    }
    const P = (y, u) => [(u + y * sp) / cp, y];                                   // Schnitt der Wandparallelen u mit der Geraden y = konst.
    const bpEcken = [P(yMin, uV), P(yMin, uH), P(yMax, uH), P(yMax, uV)];         // Grundriss der Bodenplatte im Modellsystem (ohne Versatz)
    let bpTeile = null;                                                           // mit Versatz: konvexe Streifen parallel zur Brückenachse
    if (versatz) {
      // Versatzachse teilt die Platte: der +Y-Teil wird um vsV verschoben. Parallel zur Brückenachse liegt die Teilung bei y = yV,
      // rechtwinklig zur Wandachse bei v = v0 (Wandnormale). Der verschobene Teil gleitet entlang der Teilung bzw. stößt an ihr an, ohne Scherung.
      const f = vsWinkel ? (p => vvon(p) - v0) : (p => p[1] - yV);
      const lage = vsWinkel ? vvon : (p => p[1]);
      const minL = Math.min(...bpEcken.map(lage)), maxL = Math.max(...bpEcken.map(lage));
      if (!(v0 > minL + 0.01 && v0 < maxL - 0.01) && !vsWinkel) return { fehler: "Versatz: Die Versatzachse muss durch die Bodenplatte verlaufen (y zwischen den Plattenseiten)." };
      const sn = p => (Math.abs(f(p)) < 0.02 ? 0 : f(p));
      const teilen = (poly, sg) => {
        const out = [];
        for (let k = 0; k < poly.length; k++) {
          const A = poly[k], B = poly[(k + 1) % poly.length];
          const fa = sg * sn(A), fb = sg * sn(B);                       // Punkte weniger als 2 cm von der Teilung liegen auf ihr
          if (fa >= -1e-12) out.push(A);
          if ((fa > 1e-12 && fb < -1e-12) || (fa < -1e-12 && fb > 1e-12)) { const t = fa / (fa - fb); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
        }
        return out;
      };
      const unten = teilen(bpEcken, -1), oben = teilen(bpEcken, 1).map(p => Vek.add([p[0], p[1], 0], vsV).slice(0, 2));
      bpTeile = [unten, oben].filter(q => q.length >= 3);
      info.push(vsWinkel
        ? `Bodenplatte mit Versatz: Teilung an der Versatzachse rechtwinklig zur Wandachse (${fmt(v0, 3)} m von der Wandmitte); der +Y-Teil ist um ${fmt(vsE, 3)} m verschoben, ohne Lücke.`
        : `Bodenplatte mit Versatz: Teilung an der Versatzachse (y = ${fmt(yV, 3)} m); der +Y-Teil ist um ${fmt(vsE, 3)} m parallel zur Brückenachse verschoben.`);
    }
    S.unshift(new Schale("Bodenplatte", dF, [0, 0, dF / 2], [1, 0, 0], [0, 1, 0], bpTeile ? bpTeile[0] : bpEcken, { grund: true, teile: bpTeile }));
    info.push(schief
      ? `Bodenplatte (Parallelogramm): ${fmt(uH - uV, 3)} m senkrecht zur Wand, ${fmt(yMax - yMin, 3)} m rechtwinklig zur Brückenachse (Seitenkanten bei y = ${fmt(yMin, 3)} / ${fmt(yMax, 3)} m); Vorderkante ${fmt(-uV, 3)} m vor der Wandvorderseite.`
      : `Bodenplatte: ${fmt(uH - uV, 3)} m × ${fmt(yMax - yMin, 3)} m (Seitenkanten bei y = ${fmt(yMin, 3)} / ${fmt(yMax, 3)} m); Vorderkante ${fmt(-uV, 3)} m vor der Wandvorderseite.`);
    for (const { name, E } of fluegelEnden)
      if (E.some(p => !(bpTeile || [bpEcken]).some(t => Widerlager._imPolygon(p, t, 1e-7)))) hinweise.push(`${name}: Das Ende ragt über die Bodenplatte hinaus.`);

    // Maßketten für die 3D-Ansicht (wandbezogen aufgebaut, im Modellsystem gespeichert)
    const masse = [], K = Bauwerk.kette, L = (u, v, z) => G([u, v, z]);
    const ecke = bpEcken.map(p => [uvon(p), vvon(p)]);                            // Plattenecken wandbezogen: vorn −, hinten −, hinten +, vorn +
    const vS = Math.min(ecke[0][1], ecke[1][1]);
    K(masse, [L(uV, ecke[0][1], 0), L(0, vEnde(-1, 0), 0), L(tw, vEnde(-1, tw), 0), L(uH, ecke[1][1], 0)], L(0, -1, 0), "grundriss",
      [["Vorsprung vor der Wand", ueber ? "bpUeV" : "bpLv"], ["Dicke Widerlagerwand", "wwT"], ["Bodenplatte hinter der Wand", ueber ? "bpUeH" : "bpLh"]],
      ["Bodenplatte senkrecht zur Wand", null], [L(uV, vS, 0)]);
    const fM = ueber ? "bpUeS" : m.bpMittig ? "bpB" : "bpRandM", fP = ueber ? "bpUeS" : m.bpMittig ? "bpB" : "bpRandP";
    const LX = (u, v, z, dx) => GX([u, v, z], dx);                                // wie L, im versetzten Abschnitt
    if (versatz) {
      K(masse, [L(uV, ecke[0][1], 0), L(tw / 2, vEnde(-1, tw / 2), 0), L(tw / 2, v0, 0)], L(-1, 0, 0), "grundriss",
        [["Bodenplatte seitlich (−Y)", fM], ["Widerlagerwand −Y bis Versatzachse", "vsY"]]);
      K(masse, [LX(tw / 2, v0, 0, vsV), LX(tw / 2, vEnde(1, tw / 2), 0, vsV), LX(uV, ecke[3][1], 0, vsV)], L(-1, 0, 0), "grundriss",
        [["Widerlagerwand +Y ab Versatzachse", "vsY"], ["Bodenplatte seitlich (+Y)", fP]], null, [LX(uV, ecke[3][1], 0, vsV)]);
      K(masse, [L(tw / 2, v0, dF + hw), LX(tw / 2, v0, dF + hw, vsV)], [0, 0, 1], "grundriss", [[vsWinkel ? "Versatz rechtwinklig zur Wandachse" : "Versatz parallel zur Brückenachse", "vsE"]], null,
        m.kwAn === "ja" ? [L(tw / 2, v0, dF + hw + m.kwH)] : []);
    } else K(masse, [L(uV, ecke[0][1], 0), L(tw / 2, vEnde(-1, tw / 2), 0), L(tw / 2, vEnde(1, tw / 2), 0), L(uV, ecke[3][1], 0)], L(-1, 0, 0), "grundriss",
      [["Bodenplatte seitlich (−Y)", fM], ["Breite Widerlagerwand", "wwB"], ["Bodenplatte seitlich (+Y)", fP]],
      ["Bodenplatte entlang der Vorderkante", !ueber && m.bpMittig ? "bpB" : null]);
    const vH = vEnde(-1, 0), hPkt = [L(0, vH, 0), L(0, vH, dF), L(0, vH, dF + hw)], hAbs = [["Dicke Bodenplatte", "bpD"], ["Höhe Widerlagerwand", "wwH"]];
    if (m.kwAn === "ja") {
      const xm = m.kwBue ? tw - m.kwT / 2 : Number.isFinite(m.kwX) ? m.kwX : tw / 2, zk = dF + hw + m.kwH;
      hPkt.push(L(0, vH, zk)); hAbs.push(["Höhe Kammerwand", "kwH"]);
      K(masse, [LX(xm - m.kwT / 2, vEnde(1, xm), zk, vsV), LX(xm + m.kwT / 2, vEnde(1, xm), zk, vsV)], [0, 0, 1], "bauteil", [["Dicke Kammerwand", "kwT"]]);
    }
    K(masse, hPkt, L(0, -1, 0), "hoehe", hAbs, ["Gesamthöhe", null], [L(0, vS, 0)]);
    for (const { name, M0, d, nin, tf, len, dx, feld, bu1, bu2, h1, h2 } of fluegelMasse) {
      const O = (s, z, f = 0) => LX(M0[0] - nin[0] * tf / 2 + d[0] * s + f * nin[0] * tf, M0[1] - nin[1] * tf / 2 + d[1] * s + f * nin[1] * tf, z, dx);
      const aus = G([-nin[0], -nin[1], 0]), vor = G([d[0], d[1], 0]);
      K(masse, [O(0, bu1), O(len, bu1)], aus, "bauteil", [[`${name}: Länge`, feld]]);
      K(masse, [O(0, bu1), O(0, h1)], aus, "hoehe", [[`${name}: Höhe am Anschluss`, "fwH1"]]);
      if (m.fwH2 > 0) K(masse, [O(len, bu2), O(len, h2)], vor, "hoehe", [[`${name}: Höhe am freien Ende`, "fwH2"]]);
      K(masse, [O(len, dF + m.fwH2), O(len, dF + m.fwH2, 1)], vor, "bauteil", [[`${name}: Dicke`, "fwT"]]);
    }
    if (schief) masse.push({ typ: "winkel", c: [0, 0, dF], e1: [1, 0, 0], e2: [qW[0], qW[1], 0], rad: Math.min(3, Math.max(1, bw / 4)), gruppe: "grundriss",
      name: "Kreuzungswinkel Brückenachse / Wandachse", feld: "swW", text: m.swEinh === "grad" ? `α = ${fmt(alpha, 2)}°` : `α = ${fmt(alpha / 0.9, 2)} gon` });

    const flip = m.xrichtung === "bruecke", zRef = m.zref === "ok" ? -dF : 0;
    // Mit Versatz erhält die Bodenplatte den Bereich ab 1000: Sie hat dann mehr Linien, als in einem Hunderterbereich Platz finden.
    const erg = Bauwerk.auswerten(S, { flip, zRef, fort: m.nummer === "fort", gamma: m.gamma, hinweise, kopplung, zusatz: lager.map(l => l.w),
      nummern: { Bodenplatte: versatz ? 1000 : 100, Widerlagerwand: 200, Kammerwand: 300, "Flügelwand +Y": 400, "Flügelwand −Y": 500,
        "Widerlagerwand −Y": 200, "Kammerwand −Y": 300, "Widerlagerwand +Y": 600, "Kammerwand +Y": 700 } });
    // Lagerpunkte: Nummern ab 901 bzw. fortlaufend; ref = Wandpunkt auf der Mittelfläche; mittig stehende Lager nutzen den Wandpunkt selbst
    const TA = p => [flip ? -p[0] : p[0], p[1], p[2] + zRef];
    let nrL = m.nummer === "fort" ? Math.max(...erg.bauteile.flatMap(b => b.punkte.map(p => p.nr))) : 900;
    erg.lager = lager.map(l => {
      const w = TA(l.w), p = TA(l.p), wand = erg.bauteile.find(b => b.name === l.wand);
      const ref = erg.knoten.find(q => Math.hypot(q.x - w[0], q.y - w[1], q.z - w[2]) < 0.035), mittig = Math.abs(l.a - tw / 2) < 1e-6;
      return { name: l.name, wand: l.wand, ref: ref ? ref.nr : null, mittig, nr: mittig && ref ? ref.nr : ++nrL, x: p[0], y: p[1], z: p[2] };
    });
    if (erg.lager.length) info.push(`${erg.lager.length} Lagerpunkt(e) auf OK Widerlagerwand; Lager außerhalb der Wandmittelfläche sind starr an die Wand angeschlossen.`);
    erg.info = info;
    // Starre Kopplung Kammerwand – Widerlagerwand am Wandkopf: jeder Unterkantenpunkt der Kammerwand (SPTP KF) wird mit dem
    // nächstliegenden Oberkantenpunkt der Widerlagerwand desselben Abschnitts verbunden; der Hebelarm wird berücksichtigt.
    erg.kammerKopplung = [];
    if (m.kwAn === "ja") {
      for (const kb of erg.bauteile.filter(b => b.name.startsWith("Kammerwand"))) {
        const wb = erg.bauteile.find(b => b.name === "Widerlagerwand" + kb.name.slice("Kammerwand".length));
        if (!wb) continue;
        const idsK = new Set(kb.flaechen.flatMap(f => f.pn)), idsW = new Set(wb.flaechen.flatMap(f => f.pn));
        const pK = erg.knoten.filter(p => idsK.has(p.nr)), pW = erg.knoten.filter(p => idsW.has(p.nr));
        if (!pK.length || !pW.length) continue;
        const bot = Math.min(...pK.map(p => p.z)), top = Math.max(...pW.map(p => p.z));
        const unten = pK.filter(p => Math.abs(p.z - bot) < 1e-3), oben = pW.filter(p => Math.abs(p.z - top) < 1e-3);
        for (const k of unten) {
          let best = null, bd = Infinity;
          for (const w of oben) { const d = Math.hypot(w.x - k.x, w.y - k.y, w.z - k.z); if (d < bd) { bd = d; best = w; } }
          if (best && bd > 0.035) erg.kammerKopplung.push({ kammer: k.nr, wand: best.nr, abstand: bd, name: kb.name });
        }
      }
      if (erg.kammerKopplung.length) info.push(`Kammerwand: ${erg.kammerKopplung.length} Unterkantenpunkte sind am Wandkopf starr an die Widerlagerwand gekoppelt (SPTP KF, Hebelarm berücksichtigt).`);
    }
    erg.masse = Bauwerk.masseAusgeben(masse, flip, zRef);
    return erg;
  }
}

/** Vollrahmen (Sohlplatte) und Halbrahmen (Wände auf Fundamenten) als Schalen; Querschnitt in der X–Z-Ebene, Länge in Y. */
class Rahmenbauwerk {
  static berechne(m) {
    if (![m.W, m.H, m.L, m.tw, m.dD].every(v => v > 0)) return { fehler: "Lichte Weite, lichte Höhe, Länge, Wand- und Deckendicke müssen größer als 0 sein." };
    if (!(m.gamma > 0)) return { fehler: "Wichte des Betons muss größer als 0 sein." };
    const voll = m.art === "voll", hinweise = [], { W, H, L, tw, dD } = m, R = Bauwerk.rechteck;
    const xl = -tw / 2, xr = W + tw / 2, zD = H + dD / 2, S = [];           // Wandmittelebenen und Mittelfläche der Decke
    let basis, zWu;                                                         // basis: Dicke unter der lichten Höhe, zWu: Wandfuß (Mittelfläche der Gründung)
    if (voll) {
      if (!(m.dS > 0) || !(m.so >= 0)) return { fehler: "Sohlplatte: Dicke > 0 und Überstand ≥ 0 eingeben." };
      basis = m.dS; zWu = -m.dS / 2;
      S.push(new Schale("Sohlplatte", m.dS, [0, 0, zWu], [1, 0, 0], [0, 1, 0], R(xl - m.so, xr + m.so, 0, L), { grund: true }));
    } else {
      if (!(m.fh > 0) || !(m.fa >= 0) || !(m.fi >= 0)) return { fehler: "Fundamente: Höhe > 0, Überstände ≥ 0 eingeben." };
      if (m.fi > W / 2) return { fehler: "Der innere Fundamentüberstand darf nicht größer als die halbe lichte Weite sein." };
      basis = m.fh; zWu = -m.fh / 2;
      S.push(new Schale("Fundament links", m.fh, [0, 0, zWu], [1, 0, 0], [0, 1, 0], R(-tw - m.fa, m.fi, 0, L), { grund: true }));
      S.push(new Schale("Fundament rechts", m.fh, [0, 0, zWu], [1, 0, 0], [0, 1, 0], R(W - m.fi, W + tw + m.fa, 0, L), { grund: true }));
      hinweise.push("Halbrahmen: Es ist keine durchgehende Sohle modelliert, die Wände stehen auf Fundamenten.");
    }
    S.push(new Schale("Wand links", tw, [xl, 0, 0], [0, 1, 0], [0, 0, 1], R(0, L, zWu, zD)));
    S.push(new Schale("Wand rechts", tw, [xr, 0, 0], [0, 1, 0], [0, 0, 1], R(0, L, zWu, zD)));
    S.push(new Schale("Decke", dD, [0, 0, zD], [1, 0, 0], [0, 1, 0], R(xl, xr, 0, L)));
    // Maßketten für die 3D-Ansicht (Querschnitt an der Stirnseite y = 0, Länge an der Oberseite)
    const masse = [], K = Bauwerk.kette, zO = H + dD, zU = -basis;
    const xSo = voll ? [xl - m.so, xr + m.so] : [-tw - m.fa, W + tw + m.fa];
    K(masse, [[-tw, 0, zO], [0, 0, zO], [W, 0, zO], [W + tw, 0, zO]], [0, 0, 1], "grundriss",
      [["Wanddicke links", "tw"], ["Lichte Weite", "W"], ["Wanddicke rechts", "tw"]], ["Außenbreite", null]);
    K(masse, [[W + tw, 0, zO], [W + tw, L, zO]], [1, 0, 0], "grundriss", [["Länge", "L"]], null, [[xSo[1], 0, zO]]);
    K(masse, [[-tw, 0, zU], [-tw, 0, 0], [-tw, 0, H], [-tw, 0, zO]], [-1, 0, 0], "hoehe",
      [[voll ? "Dicke Sohlplatte" : "Höhe Fundament", voll ? "dS" : "fh"], ["Lichte Höhe", "H"], ["Dicke Decke", "dD"]], ["Gesamthöhe", null], [[xSo[0], 0, zU]]);
    if (voll) K(masse, [[xSo[0], 0, zU], [xSo[1], 0, zU]], [0, 0, -1], "bauteil", [["Breite Sohlplatte", "so"]]);
    else {
      K(masse, [[-tw - m.fa, 0, zU], [-tw, 0, zU], [0, 0, zU], [m.fi, 0, zU]], [0, 0, -1], "bauteil",
        [["Fundamentüberstand außen", "fa"], ["Wanddicke", "tw"], ["Fundamentüberstand innen", "fi"]], ["Fundament links", null]);
      K(masse, [[W - m.fi, 0, zU], [W, 0, zU], [W + tw, 0, zU], [W + tw + m.fa, 0, zU]], [0, 0, -1], "bauteil",
        [["Fundamentüberstand innen", "fi"], ["Wanddicke", "tw"], ["Fundamentüberstand außen", "fa"]], ["Fundament rechts", null]);
    }
    const zRef = m.zref === "ok" ? 0 : basis;
    const erg = Bauwerk.auswerten(S, { flip: false, zRef, fort: m.nummer === "fort", gamma: m.gamma, hinweise,
      nummern: { Sohlplatte: 100, "Wand links": 200, "Wand rechts": 300, Decke: 400, "Fundament links": 500, "Fundament rechts": 600 } });
    erg.masse = Bauwerk.masseAusgeben(masse, false, zRef);
    return erg;
  }
}

/** Zeichnung: Grundriss (X–Y) und Ansicht (X–Z) der Mittelflächen; Überlappungsbereiche gestrichelt/orange. */
class ModellZeichnung {
  constructor(cvGrundriss, cvAnsicht) { this.cg = cvGrundriss; this.ca = cvAnsicht; this.zachse = "x"; }

  /** @param {object} erg Ergebnis, @param {number} sel markierte Punktnummer, @param {Object<string,boolean>} sichtbar Gruppensichtbarkeit */
  zeichne(erg, sel, sichtbar) {
    this._ansicht(this.cg, erg, sel, sichtbar, 0, 1, "Grundriss (X–Y), Mittelflächen");
    this._ansicht(this.ca, erg, sel, sichtbar, 0, 2, "Ansicht (X–Z), Mittelflächen");
  }

  _ansicht(cv, erg, sel, sichtbar, ia, iv, titel) {
    const { g, w, h } = canvasVorbereiten(cv);
    if (w < 60 || h < 60 || !erg || erg.fehler) return;
    const koord = p => [p.x, p.y, p.z], alle = erg.bauteile.flatMap(b => b.punkte.map(koord));
    const lo = k => Math.min(...alle.map(p => p[k])), hi = k => Math.max(...alle.map(p => p[k]));
    const rand = 28, bx = Math.max(hi(ia) - lo(ia), 1e-6), by = Math.max(hi(iv) - lo(iv), 1e-6);
    const sk = Math.min((w - 2 * rand) / bx, (h - 2 * rand - 8) / by);
    const X = p => rand + (p[ia] - lo(ia)) * sk + ((w - 2 * rand) - bx * sk) / 2;
    const Y = p => h - rand - (p[iv] - lo(iv)) * sk - ((h - 2 * rand - 8) - by * sk) / 2;
    g.font = "10px sans-serif"; g.lineWidth = 1.2;
    for (const k of erg.koerper) {
      if (sichtbar[k.gruppe] === false) continue;
      g.beginPath(); k.mitte.forEach((p, i) => (i ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.closePath();
      g.setLineDash(k.ueb ? [4, 3] : []); g.fillStyle = k.ueb ? "rgba(243,156,18,.35)" : k.farbe + "22"; g.strokeStyle = k.ueb ? "#e67e22" : k.farbe;
      g.fill(); g.stroke();
    }
    g.setLineDash([]);
    const belegt = new Set();
    for (const b of erg.bauteile) {
      if (sichtbar[b.name] === false && sichtbar[`${b.name} Überlappungsbereich`] === false) continue;
      g.fillStyle = b.farbe; g.textAlign = "left";
      for (const p of b.punkte) {
        const q = koord(p), key = `${Math.round(X(q))}|${Math.round(Y(q))}`;
        if (belegt.has(key) && p.nr !== sel) continue;                 // deckungsgleiche Punkte nur einmal beschriften
        belegt.add(key); g.fillText(p.nr, X(q) + 3, Y(q) - 3);
      }
    }
    g.fillStyle = "#1a9850";
    (erg.lager || []).forEach((l, i) => { const q = koord(l); g.fillRect(X(q) - 3, Y(q) - 3, 6, 6); if (iv === 1) g.fillText(`L${i + 1}`, X(q) + 6, Y(q) + 9); });
    const gew = erg.bauteile.flatMap(b => b.punkte).find(p => p.nr === sel);
    if (gew) { g.strokeStyle = "#e60023"; g.lineWidth = 2; g.beginPath(); g.arc(X(koord(gew)), Y(koord(gew)), 6, 0, 7); g.stroke(); }
    g.fillStyle = "#555"; g.textAlign = "left"; g.fillText(titel, 6, 12);
    this._achsenzeichen(g, w, ia, iv);
  }

  /**
   * Zeichnet die Sofistik-Achsen (X, Y, Z) in der Lage zur Zeichnung oben rechts: Pfeil, wenn die Achse in der Zeichenebene liegt,
   * sonst Kreis mit Punkt (zeigt zum Betrachter) bzw. Kreuz (zeigt vom Betrachter weg).
   * Grundriss: Betrachter oben (+z); Ansicht (X–Z): Betrachter bei −y.
   */
  _achsenzeichen(g, w, ia, iv) {
    const ox = w - 44, oy = 44, achsen = ModellSeite.sofiAchsen(this.zachse), zumBetrachter = iv === 1 ? 2 : 1, vorz = iv === 1 ? 1 : -1;
    g.font = "bold 11px sans-serif"; g.lineWidth = 1.5; g.textAlign = "left";
    for (const [n, v, f] of [["X", achsen.X, "#c0392b"], ["Y", achsen.Y, "#27ae60"], ["Z", achsen.Z, "#2980b9"]]) {
      g.strokeStyle = g.fillStyle = f;
      const dx = v[ia], dy = v[iv];
      if (Math.abs(dx) + Math.abs(dy) > 0.5) {
        g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + dx * 26, oy - dy * 26); g.stroke();
        g.fillText(n, ox + dx * 31 - 3, oy - dy * 31 + 4);
      } else {
        g.beginPath(); g.arc(ox, oy, 6, 0, 7); g.stroke();
        if (v[zumBetrachter] * vorz > 0) { g.beginPath(); g.arc(ox, oy, 1.8, 0, 7); g.fill(); }
        else { g.beginPath(); g.moveTo(ox - 3.5, oy - 3.5); g.lineTo(ox + 3.5, oy + 3.5); g.moveTo(ox + 3.5, oy - 3.5); g.lineTo(ox - 3.5, oy + 3.5); g.stroke(); }
        g.fillText(n, ox + 8, oy - 8);
      }
    }
  }
}

/**
 * Interaktive 3D-Ansicht (Canvas, ohne Bibliothek): orthografische Projektion, Flächen nach Tiefe sortiert, schattiert.
 * Darstellung wahlweise als Volumenkörper (Mittelfläche ± Dicke/2) oder als Mittelflächen.
 * Ziehen = drehen, Mausrad/Zwei-Finger-Geste = zoomen, Doppelklick = zurücksetzen. Z zeigt nach oben.
 */
class Modell3D {
  static STANDARD = { az: -35 * Math.PI / 180, el: 25 * Math.PI / 180, zoom: 1, px: 0, py: 0 };   // px, py: Verschiebung in CSS-Pixeln

  constructor(canvas) {
    this.cv = canvas; this.erg = null; this.sel = null; this.nummern = false; this.modus = "volumen"; this.sichtbar = {}; this.zachse = "x";
    // Maßketten: ein/aus, Auswahl ("alle" | "grundriss" | "hoehe" | "bauteil"), Maß unter dem Zeiger, Trefferflächen, Rückruf bei Klick auf ein Maß
    this.massAn = true; this.massArt = "alle"; this.hover = null; this._treffer = []; this.beiMass = null;
    Object.assign(this, Modell3D.STANDARD);
    this._ereignisse();
    if (window.ResizeObserver) new ResizeObserver(() => this.zeichne()).observe(canvas);
  }

  setze(erg, sel, sichtbar) { this.erg = erg; this.sel = sel; this.sichtbar = sichtbar || {}; this.hover = null; this.zeichne(); }
  ansicht(az, el) { this.az = az * Math.PI / 180; this.el = el * Math.PI / 180; this.zeichne(); }
  zuruecksetzen() { Object.assign(this, Modell3D.STANDARD); this.zeichne(); }

  /** Weltpunkt → Kamerakoordinaten {u: rechts, s: oben, d: Tiefe (größer = weiter weg)} */
  _kam(x, y, z) {
    const ca = Math.cos(this.az), sa = Math.sin(this.az), ce = Math.cos(this.el), se = Math.sin(this.el);
    const v = x * sa + y * ca;
    return { u: x * ca - y * sa, s: z * ce + v * se, d: v * ce - z * se };
  }

  zeichne() {
    const cv = this.cv; if (!cv.clientWidth || !cv.clientHeight) return;
    const { g, w, h } = canvasVorbereiten(cv);
    const erg = this.erg; if (!erg || erg.fehler) { this._treffer = []; return; }
    const sichtbar = k => this.sichtbar[k.gruppe] !== false;
    const alle = erg.koerper.flatMap(k => k.punkte), mid = i => (Math.min(...alle.map(p => p[i])) + Math.max(...alle.map(p => p[i]))) / 2;
    const c = [mid(0), mid(1), mid(2)], R = Math.max(...alle.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) || 1;
    const sk = Math.min(w, h) / (2 * R * 1.12) * this.zoom;
    const P = p => { const k = this._kam(p[0] - c[0], p[1] - c[1], p[2] - c[2]); return { x: w / 2 + this.px + k.u * sk, y: h / 2 + this.py - k.s * sk, d: k.d }; };
    const ca = Math.cos(this.az), sa = Math.sin(this.az), ce = Math.cos(this.el), se = Math.sin(this.el);

    // Körper: Gründung zuerst, übrige von hinten nach vorn
    const koerper = erg.koerper.filter(sichtbar).map(k => ({ k, pr: k.punkte.map(P), tiefe: k.punkte.reduce((a, p) => a + P(p).d, 0) / k.punkte.length }));
    koerper.sort((a, b) => (a.k.grund && !b.k.grund ? -1 : b.k.grund && !a.k.grund ? 1 : b.tiefe - a.tiefe));
    g.lineJoin = "round"; g.lineWidth = 1;

    for (const { k, pr } of koerper) {
      if (this.modus === "flaeche") {                                   // Mittelfläche: halbtransparent, beidseitig sichtbar
        const q = k.mitte.map(P);
        g.globalAlpha = 0.6; g.fillStyle = k.farbe; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.fill();
        g.globalAlpha = 1; g.strokeStyle = k.ueb ? "#b9770e" : "rgba(0,0,0,.55)"; g.setLineDash(k.ueb ? [4, 3] : []); g.stroke(); g.setLineDash([]);
        continue;
      }
      const fl = [];
      for (const fe of k.flaechen) {
        const n = fe.n, nv = n[0] * sa + n[1] * ca, nd = nv * ce - n[2] * se;
        if (nd >= 0) continue;                                          // Rückseite (vom Betrachter abgewandt)
        const nu = n[0] * ca - n[1] * sa, ns = n[2] * ce + nv * se;
        const licht = Math.max(0, nu * -0.35 + ns * 0.75 + (-nd) * 0.55);
        fl.push({ pts: fe.idx.map(i => pr[i]), tiefe: fe.idx.reduce((a, i) => a + pr[i].d, 0) / fe.idx.length, licht });
      }
      fl.sort((a, b) => b.tiefe - a.tiefe);
      g.globalAlpha = k.ueb ? 0.65 : 1;
      for (const f of fl) {
        g.fillStyle = Modell3D.schattiere(k.farbe, 0.5 + 0.5 * Math.min(1, f.licht)); g.strokeStyle = "rgba(0,0,0,.45)";
        g.beginPath(); f.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.fill(); g.stroke();
      }
      g.globalAlpha = 1;
    }

    this._zusatz(g, P);
    this._masse(g, P, R * 0.07);

    // Punktnummern bzw. gewählter Punkt
    g.font = "10px sans-serif"; g.textAlign = "left";
    for (const b of erg.bauteile) {
      if (this.sichtbar[b.name] === false && this.sichtbar[`${b.name} Überlappungsbereich`] === false) continue;
      for (const p of b.punkte) {
        const q = P([p.x, p.y, p.z]);
        if (this.nummern) { g.fillStyle = "#222"; g.fillText(p.nr, q.x + 3, q.y - 3); }
        if (p.nr === this.sel) {
          g.strokeStyle = "#e60023"; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, 7, 0, 7); g.stroke();
          g.fillStyle = "#e60023"; g.font = "bold 11px sans-serif"; g.fillText(`${p.nr}  (${ModellSeite.sofiKoord([p.x, p.y, p.z], this.zachse).map(v => fmt(v, 2)).join(" | ")})`, q.x + 10, q.y - 8);
          g.font = "10px sans-serif";
        }
      }
    }
    this._achsen(g, h);
  }

  /** Starrkopplungen (gestrichelte Verbindung der gekoppelten Wandenden) und Lagerpunkte (Quadrat mit Nummer) */
  _zusatz(g, P) {
    const da = n => this.sichtbar[n] !== false;
    g.save(); g.strokeStyle = g.fillStyle = "#c2185b"; g.font = "bold 11px sans-serif"; g.textAlign = "left";
    for (const k of this.erg.kopplungen || []) {
      if (!da(k.a) || !da(k.b)) continue;
      g.lineWidth = 2; g.setLineDash([]); g.beginPath();
      for (const q of [k.pa, k.pb]) { const u = P([q[0], q[1], k.z0]), o = P([q[0], q[1], k.z1]); g.moveTo(u.x, u.y); g.lineTo(o.x, o.y); }
      g.stroke(); g.lineWidth = 1.2; g.setLineDash([5, 3]); g.beginPath();
      for (let i = 0; i <= 6; i++) { const z = k.z0 + (k.z1 - k.z0) * i / 6, a = P([k.pa[0], k.pa[1], z]), b = P([k.pb[0], k.pb[1], z]); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
      g.stroke();
    }
    g.setLineDash([]); g.fillStyle = "#1a9850"; g.strokeStyle = "#fff"; g.lineWidth = 1;
    (this.erg.lager || []).forEach((l, i) => {
      if (!da(l.wand)) return;
      const q = P([l.x, l.y, l.z]); g.fillRect(q.x - 5, q.y - 5, 10, 10); g.strokeRect(q.x - 5, q.y - 5, 10, 10); g.fillText(`L${i + 1}`, q.x + 8, q.y + 4);
    });
    g.restore();
  }

  /**
   * Maßketten: Maßlinie parallel zur Kette im Abstand reihe · abst neben dem äußersten Punkt, Hilfslinien ab den Bauteilpunkten,
   * Schrägstriche an den Enden, Maßzahl [m] lesbar ausgerichtet. Die Maße drehen mit der Ansicht; Maße, deren Linie zum
   * Betrachter zeigt, werden ausgelassen. Merkt sich die Trefferflächen (Maßlinie und Maßzahl) für Hover und Klick.
   */
  _masse(g, P, abst) {
    this._treffer = [];
    const masse = this.erg.masse;
    if (!this.massAn || !masse) return;
    g.save(); g.font = "11px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.setLineDash([]);
    masse.forEach((ms, i) => {
      if (this.massArt !== "alle" && ms.gruppe !== this.massArt) return;
      const farbe = this.hover === i ? "#e60023" : "#0b5394";
      g.strokeStyle = farbe; g.lineWidth = this.hover === i ? 2 : 1;
      if (ms.typ === "winkel") { this._winkelMass(g, P, ms, i, farbe); return; }
      const lvl = Vek.dot(ms.q, ms.r) + ms.reihe * abst;
      const a2 = Vek.add(ms.a, ms.r, lvl - Vek.dot(ms.a, ms.r)), b2 = Vek.add(ms.b, ms.r, lvl - Vek.dot(ms.b, ms.r));
      const laenge = Math.hypot(b2[0] - a2[0], b2[1] - a2[1], b2[2] - a2[2]);
      if (laenge < 1e-4) return;
      const pa = P(ms.a), pb = P(ms.b), qa = P(a2), qb = P(b2), dx = qb.x - qa.x, dy = qb.y - qa.y, l = Math.hypot(dx, dy);
      if (l < 4) return;
      const ux = dx / l, uy = dy / l, sx = (ux + uy) * Math.SQRT1_2 * 4, sy = (uy - ux) * Math.SQRT1_2 * 4;
      g.beginPath();
      for (const [p, q] of [[pa, qa], [pb, qb]]) {                                 // Hilfslinien (kleiner Abstand zum Bauteil, kurzer Überstand)
        const ex = q.x - p.x, ey = q.y - p.y, el = Math.hypot(ex, ey);
        if (el < 1) continue;
        g.moveTo(p.x + ex / el * 3, p.y + ey / el * 3); g.lineTo(q.x + ex / el * 5, q.y + ey / el * 5);
      }
      g.moveTo(qa.x, qa.y); g.lineTo(qb.x, qb.y);
      for (const q of [qa, qb]) { g.moveTo(q.x - sx, q.y - sy); g.lineTo(q.x + sx, q.y + sy); }
      g.stroke();
      let ang = Math.atan2(dy, dx);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      const text = fmt(laenge, 2), mx = (qa.x + qb.x) / 2, my = (qa.y + qb.y) / 2, w = g.measureText(text).width + 4;
      g.save(); g.translate(mx, my); g.rotate(ang);
      g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(-w / 2, -15, w, 14);
      g.fillStyle = farbe; g.fillText(text, 0, -8);
      g.restore();
      this._treffer.push({ i, ax: qa.x, ay: qa.y, bx: qb.x, by: qb.y, mx, my, ang, w, h: 14, dy: -8, text: `${text} m` });
    });
    this._tooltip(g, masse);
    g.restore();
  }

  /** Winkelmaß: Schenkel, Bogen und Text (z. B. Kreuzungswinkel); e1 gestrichelt (Bezugsachse). */
  _winkelMass(g, P, ms, i, farbe) {
    const w = Math.acos(Math.max(-1, Math.min(1, Vek.dot(ms.e1, ms.e2))));
    if (w < 1e-6) return;
    const dir = t => Vek.add(Vek.mul(ms.e1, Math.sin((1 - t) * w) / Math.sin(w)), ms.e2, Math.sin(t * w) / Math.sin(w));
    const c = P(ms.c);
    [ms.e1, ms.e2].forEach((e, k) => {
      const p = P(Vek.add(ms.c, e, ms.rad * 1.25));
      g.setLineDash(k === 0 ? [5, 3] : []); g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(p.x, p.y); g.stroke();
    });
    g.setLineDash([]); g.beginPath();
    for (let k = 0; k <= 32; k++) { const p = P(Vek.add(ms.c, dir(k / 32), ms.rad)); k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
    g.stroke();
    const t = P(Vek.add(ms.c, dir(0.5), ms.rad * 1.4)), wt = g.measureText(ms.text).width + 4;
    g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(t.x - wt / 2, t.y - 7, wt, 14);
    g.fillStyle = farbe; g.fillText(ms.text, t.x, t.y);
    this._treffer.push({ i, mx: t.x, my: t.y, ang: 0, w: wt, h: 14, dy: 0, text: ms.text });
  }

  /** Hinweis zum Maß unter dem Zeiger: Bezeichnung, Wert und ob ein Klick zum Eingabefeld führt. */
  _tooltip(g, masse) {
    const t = this._treffer.find(x => x.i === this.hover); if (!t) return;
    const ms = masse[t.i], text = `${ms.name}: ${t.text}${ms.feld ? "  –  Klick: Eingabefeld" : ""}`;
    g.font = "bold 11px sans-serif"; g.textAlign = "left";
    const w = g.measureText(text).width + 10, cw = this.cv.clientWidth;
    const x = Math.max(4, Math.min(cw - w - 4, t.mx - w / 2)), y = Math.max(4, t.my + t.dy - 34);
    g.fillStyle = "rgba(33,37,41,.92)"; g.fillRect(x, y, w, 18);
    g.fillStyle = "#fff"; g.fillText(text, x + 5, y + 9);
  }

  /** Maß an der Bildschirmposition (x, y): Abstand zur Maßlinie ≤ 6 px oder Zeiger auf der Maßzahl. @returns {number|null} Index in erg.masse */
  _trefferBei(x, y) {
    let best = null, bd = 6;
    for (const t of this._treffer) {
      let d = Infinity;
      if (t.ax !== undefined) {
        const ex = t.bx - t.ax, ey = t.by - t.ay, l2 = ex * ex + ey * ey || 1;
        const s = Math.max(0, Math.min(1, ((x - t.ax) * ex + (y - t.ay) * ey) / l2));
        d = Math.hypot(x - t.ax - s * ex, y - t.ay - s * ey);
      }
      const c = Math.cos(t.ang), sn = Math.sin(t.ang), lx = (x - t.mx) * c + (y - t.my) * sn, ly = -(x - t.mx) * sn + (y - t.my) * c;
      if (Math.abs(lx) <= t.w / 2 && Math.abs(ly - t.dy) <= t.h / 2) d = 0;
      if (d < bd) { bd = d; best = t.i; }
    }
    return best;
  }

  /** Zeigerposition relativ zum Canvas (CSS-Pixel) */
  _pos(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  /** Hover über einem Maß: hervorheben, Zeiger als Hand */
  _hoverPruefen(e) {
    const i = this.massAn ? this._trefferBei(...this._pos(e)) : null;
    this.cv.style.cursor = i !== null ? "pointer" : "grab";
    if (i !== this.hover) { this.hover = i; this.zeichne(); }
  }

  /** Farbe (#rrggbb) mit Faktor f abdunkeln bzw. aufhellen */
  static schattiere(hex, f) {
    const v = [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f + (f > 1 ? 30 : 0))));
    return `rgb(${v[0]},${v[1]},${v[2]})`;
  }

  /** Achsenkreuz unten links: die Sofistik-Achsen (bei „z nach unten“ zeigt Z nach unten), das Modell bleibt aufrecht gezeichnet */
  _achsen(g, h) {
    const o = { x: 34, y: h - 30 }, achsen = ModellSeite.sofiAchsen(this.zachse);
    g.font = "bold 11px sans-serif"; g.lineWidth = 1.5;
    for (const [n, v, f] of [["X", achsen.X, "#c0392b"], ["Y", achsen.Y, "#27ae60"], ["Z", achsen.Z, "#2980b9"]]) {
      const k = this._kam(...v);
      g.strokeStyle = g.fillStyle = f; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x + k.u * 22, o.y - k.s * 22); g.stroke();
      g.fillText(n, o.x + k.u * 27 - 3, o.y - k.s * 27 + 4);
    }
  }

  /**
   * Bedienung: Linksklick ziehen = drehen; mittlere Maustaste ziehen = verschieben; Strg + Mausrad = zoomen (ohne Strg scrollt
   * die Seite); zwei Finger = zoomen; Doppelklick = zurücksetzen. Mittlere Taste blockiert den Browser-Autoscroll.
   */
  _ereignisse() {
    const zeiger = new Map();
    let abstand = 0, bewegt = 0;                                          // bewegt: Zeigerweg seit pointerdown (Klick ↔ Drehen)
    const d2 = () => { const [a, b] = [...zeiger.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    this.cv.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });
    this.cv.addEventListener("auxclick", e => e.preventDefault());
    this.cv.addEventListener("pointerdown", e => {
      if (e.button !== 0 && e.button !== 1) return;
      if (e.button === 1) e.preventDefault();
      zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY, mitte: e.button === 1 });
      this.cv.setPointerCapture(e.pointerId);
      if (zeiger.size === 1) bewegt = 0;
      if (zeiger.size === 2) { abstand = d2(); bewegt = Infinity; }
    });
    this.cv.addEventListener("pointermove", e => {
      const z = zeiger.get(e.pointerId); if (!z) { this._hoverPruefen(e); return; }
      const dx = e.clientX - z.x, dy = e.clientY - z.y; z.x = e.clientX; z.y = e.clientY;
      bewegt += Math.abs(dx) + Math.abs(dy);
      if (zeiger.size === 2) { const n = d2(); if (abstand > 0) this.zoom = Math.max(0.3, Math.min(6, this.zoom * n / abstand)); abstand = n; }
      else if (z.mitte) { this.px += dx; this.py += dy; }                                   // mittlere Taste: verschieben
      else { this.az += dx * 0.01; this.el = Math.max(-1.5, Math.min(1.5, this.el + dy * 0.01)); }   // links: drehen
      this.zeichne();
    });
    const ende = e => { zeiger.delete(e.pointerId); abstand = 0; };
    this.cv.addEventListener("pointerup", e => {
      const z = zeiger.get(e.pointerId);
      const klick = !!z && !z.mitte && zeiger.size === 1 && bewegt < 4;   // kurzer Linksklick ohne Drehen: Maß anwählen
      ende(e);
      if (!klick || !this.massAn) return;
      const i = this._trefferBei(...this._pos(e));
      if (i !== null && this.beiMass) this.beiMass(this.erg.masse[i]);
    });
    this.cv.addEventListener("pointercancel", ende);
    this.cv.addEventListener("pointerleave", () => { if (!zeiger.size && this.hover !== null) { this.hover = null; this.zeichne(); } });
    // Mausrad: nur mit Strg zoomen; ohne Strg bleibt das Scrollen der Seite erhalten
    this.cv.addEventListener("wheel", e => {
      if (!e.ctrlKey) return;
      e.preventDefault(); this.zoom = Math.max(0.3, Math.min(6, this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); this.zeichne();
    }, { passive: false });
    this.cv.addEventListener("dblclick", () => this.zuruecksetzen());
  }
}

/** Gemeinsame Seitenlogik der Modellierungs-Bauteile: Eingabefelder, Zeichnungen, 3D, Gruppen, Kennwerte, Koordinatenauszug. */
class ModellSeite {
  /**
   * @param {{p:string, sektion:string, schluessel:string, felder:string[], beispiel:()=>object, rechner:(m:object)=>object, info:string, erkennung:string}} o
   *   p: Präfix der Element-IDs (z. B. "mo-"), erkennung: Parameter, an dem ein gespeichertes Modell erkannt wird
   */
  constructor(o) {
    // Nur Felder verwenden, die im HTML vorhanden sind: Passen index.html und modellierung.js nicht zueinander (z. B. alte Datei
    // im Browser-Cache), startet das Modul trotzdem; fehlende Felder werden in der Konsole gemeldet und mit dem Beispielwert gerechnet.
    const fehlend = o.felder.filter(id => !document.getElementById(id));
    if (fehlend.length) console.warn(`Modellierung (${o.p}): Eingabefelder fehlen im HTML und werden übergangen: ${fehlend.join(", ")}`);
    Object.assign(this, { p: o.p, sektion: o.sektion, felder: o.felder.filter(id => !fehlend.includes(id)), beispiel: o.beispiel, rechner: o.rechner, infoKey: o.info });
    this.zeichnung = new ModellZeichnung(this.id("grundriss"), this.id("ansicht"));
    this.sel = null; this.sichtbar = {};                          // sichtbar: Gruppenname → ein/aus (Standard: ein)
    this.ansicht3d = new Modell3D(this.id("3d"));
    this._on("3d-nr", "input", e => { this.ansicht3d.nummern = e.target.checked; this.ansicht3d.zeichne(); });
    this._on("darst", "input", e => { this.ansicht3d.modus = e.target.value; this.ansicht3d.zeichne(); });
    // Maßketten in der 3D-Ansicht: ein/aus, Auswahl, Klick auf ein Maß springt zum zugehörigen Eingabefeld
    const massAn = this.id("3d-mass"), massArt = this.id("3d-massart");
    if (massAn) {
      this.ansicht3d.massAn = massAn.checked;
      massAn.addEventListener("input", e => { this.ansicht3d.massAn = e.target.checked; this.ansicht3d.hover = null; this.ansicht3d.zeichne(); });
    }
    if (massArt) {
      this.ansicht3d.massArt = massArt.value;
      massArt.addEventListener("input", e => { this.ansicht3d.massArt = e.target.value; this.ansicht3d.hover = null; this.ansicht3d.zeichne(); });
    }
    this.ansicht3d.beiMass = ms => this._zumFeld(ms);
    document.querySelectorAll(`#tab-${this.sektion} [data-ansicht3d]`).forEach(b => b.addEventListener("click", () => {
      const [az, el] = b.dataset.ansicht3d.split(",").map(Number); this.ansicht3d.zoom = 1; this.ansicht3d.ansicht(az, el);
    }));
    this.felder.forEach(id => this._on(id, "input", () => this.aktualisiere(), true));
    this._reiter();
    this._on("gruppen-kopieren", "click", () => this._kopiereGruppen());
    this._on("beispiel", "click", () => { this.lade(this.beispiel()); this.aktualisiere(); });
    this._on("alle-punkte", "click", () => this._kopiere(null, "punkte"));
    this._on("alle-flaechen", "click", () => this._kopiere(null, "flaechen"));
    this._on("alle-komplett", "click", () => this._kopiere(null, "komplett"));
    this._on("tabellen", "click", e => this._klick(e));
    this._on("gruppen", "input", e => this._gruppeSchalten(e));
    this._on("gruppen", "click", e => this._gruppenKnopf(e));
    window.addEventListener("resize", () => { if (document.getElementById("tab-" + this.sektion).classList.contains("aktiv")) this.aktualisiere(); });
    this.speicher = new ModellSpeicher(this.id("slots"), o.schluessel, 6, {
      holen: () => this.modell(),
      setzen: m => { this.lade(m); if (this.verlauf) this.verlauf.neu(); this.aktualisiere(); },
    });
    const start = this.speicher.start();
    this.lade(start && start[o.erkennung] !== undefined ? start : this.beispiel());
    this.verlauf = new Verlauf({
      holen: () => JSON.stringify(this.modell()),
      setzen: t => { this.lade(JSON.parse(t)); this.aktualisiere(); },
    });
    this.aktualisiere();
  }

  /** Reiter „Ansicht | Kennwerte | Sofistik-Ausgabe“ im Ergebnisbereich; beim Wechsel zur Ansicht werden die Zeichnungen neu gezeichnet. */
  _reiter() {
    const sek = document.getElementById("tab-" + this.sektion);
    sek.querySelectorAll(".ergtabs button").forEach(b => b.addEventListener("click", () => {
      sek.querySelectorAll(".ergtabs button").forEach(x => x.classList.toggle("aktiv", x === b));
      sek.querySelectorAll(".pane").forEach(pn => pn.classList.toggle("aktiv", pn.dataset.pane === b.dataset.pane));
      if (b.dataset.pane === "ansicht" && this.erg && !this.erg.fehler) this._zeichneAlles();
    }));
  }

  /**
   * Gruppendefinition für Sofistik (SOFIMSHA): feste Gruppen 0 und 1, danach die freien Gruppen und die Überlappungsgruppen
   * der Bauteile mit ihren Nummern (dieselben wie GRP in den Strukturflächen).
   * @returns {string} Eingabeblock
   */
  _gruppenText(erg) {
    const zeile = (nr, bez) => `GRUP ${String(nr).padEnd(3)} BEZ '${bez.slice(0, 32)}'`;
    const frei = erg.gruppen.filter(g => !g.ueb).sort((a, b) => a.nr - b.nr).map(g => zeile(g.nr, g.name));
    const ueb = erg.gruppen.filter(g => g.ueb).sort((a, b) => a.nr - b.nr).map(g => zeile(g.nr, "Überlapp " + g.name.replace(" Überlappungsbereich", "")));
    return ["+PROG SOFIMSHA urs:5", "KOPF Gruppendefinition", "ECHO OPT VOLL WERT JA", "SYST REST", "// Benennung der verwendeten Gruppen",
      zeile(0, "Diverses"), zeile(1, "SLN zur Lastaufbringung"), "", ...frei, ...(ueb.length ? ["", ...ueb] : []), "", "ENDE"].join("\n");
  }

  async _kopiereGruppen() {
    if (!this.gruppenText) return;
    const ok = await kopiereText(this.gruppenText);
    this.id("gruppen-kopiert").textContent = ok ? `${this.gruppenText.split("\n").length} Zeilen kopiert.` : "Kopieren nicht möglich – Browser blockiert die Zwischenablage.";
  }

  /** Bezeichnung für BEZ: „Überlappungsbereich“ wird zu „Überlappung“; Sofistik verarbeitet höchstens 32 Zeichen. */
  static bezeichnung(name) { return name.replace("Überlappungsbereich", "Überlappung").slice(0, 32); }

  /** Klick auf ein Maß in der 3D-Ansicht: zugehöriges Eingabefeld zeigen, markieren und zum Bearbeiten auswählen. */
  _zumFeld(ms) {
    const e = ms && ms.feld ? this.id(ms.feld) : null;
    if (!e || e.closest(".nr")) return;                                    // ausgeblendete Felder (nicht relevant) nicht anspringen
    e.scrollIntoView({ block: "center", behavior: "smooth" });
    e.focus({ preventScroll: true });
    if (typeof e.select === "function") e.select();
    e.style.outline = "2px solid #e60023"; e.style.outlineOffset = "1px";
    clearTimeout(this._massZeit);
    this._massZeit = setTimeout(() => { e.style.outline = ""; e.style.outlineOffset = ""; }, 1800);
  }

  /** Element mit dem Präfix dieser Seite */
  id(name) { return document.getElementById(this.p + name); }

  /** Ereignis an ein Element hängen; fehlt das Element (index.html und Skript passen nicht zueinander), wird nur gewarnt. */
  _on(name, ereignis, fn, voll = false) {
    const e = voll ? document.getElementById(name) : this.id(name);
    if (!e) { console.warn(`Modellierung: Element ${voll ? name : this.p + name} fehlt im HTML.`); return; }
    e.addEventListener(ereignis, fn);
  }

  /** Liest alle Felder; leere Zahlenfelder ergeben NaN. */
  modell() {
    const m = { ...this.beispiel() };                                  // Grundwerte für Felder, die im HTML fehlen
    for (const id of this.felder) {
      const e = document.getElementById(id), k = id.slice(3);
      m[k] = e.type === "checkbox" ? e.checked : e.type === "text" ? e.value.trim() : e.tagName === "SELECT" ? e.value : (e.value === "" ? NaN : parseFloat(e.value));
    }
    return m;
  }

  lade(m) {
    const d = this.beispiel();
    for (const id of this.felder) {
      const k = id.slice(3), v = m[k] !== undefined && m[k] !== null ? m[k] : d[k];
      const el = document.getElementById(id);
      if (el.type === "checkbox") { el.checked = v === true || v === "true"; continue; }
      el.value = Number.isFinite(v) || typeof v === "string" ? String(v) : "";
    }
  }

  zeige() { Kopfleiste.setze(this.verlauf); this.aktualisiere(); }

  aktualisiere() {
    const m = this.modell();
    if (this.speicher) this.speicher.sichern();
    Sichtbarkeit.anwenden();
    const erg = this.rechner(m);
    this.erg = erg;
    const kenn = this.id("kennwerte"), tab = this.id("tabellen"), grp = this.id("gruppen");
    if (erg.fehler) {
      kenn.innerHTML = `<span class="fehler">${erg.fehler}</span>`; tab.innerHTML = ""; grp.innerHTML = "";
      this.gruppenText = ""; this.id("gruppentext").textContent = erg.fehler;
      this.zeichnung.zeichne(erg, null, this.sichtbar); this.ansicht3d.setze(erg, null, this.sichtbar);
    } else {
      if (this.sel !== null && !erg.bauteile.some(b => b.punkte.some(p => p.nr === this.sel))) this.sel = null;
      grp.innerHTML = this._gruppenHtml(erg);
      this._zeichneAlles();
      kenn.innerHTML = this._kennwerte(erg, m);
      tab.innerHTML = this._tabellen(erg);
      this.gruppenText = this._gruppenText(erg); this.id("gruppentext").textContent = this.gruppenText;
      this._markiere();
    }
    if (this.verlauf) this.verlauf.merke();
  }

  _zeichneAlles() {
    const art = this.modell().zachse;                               // Achsensymbole und Beschriftung in Sofistik-Achsen
    this.zeichnung.zachse = art; this.ansicht3d.zachse = art;
    this.zeichnung.zeichne(this.erg, this.sel, this.sichtbar); this.ansicht3d.setze(this.erg, this.sel, this.sichtbar);
  }

  /** Gruppenliste: je Bauteil die freie Gruppe und (falls vorhanden) die Überlappungsgruppe mit Kontrollkästchen. */
  _gruppenHtml(erg) {
    let h = `<div class="gruppen-knoepfe"><button type="button" data-g-alle="1">Alle ein</button> <button type="button" data-g-alle="0">Alle aus</button>
      <button type="button" data-g-alle="ueb">nur Überlappungen</button> <button type="button" data-g-alle="frei">ohne Überlappungen</button></div><div class="gruppen-liste">`;
    for (const g of erg.gruppen) {
      const an = this.sichtbar[g.name] !== false;
      h += `<label class="cb"><input type="checkbox" data-gruppe="${g.name}"${an ? " checked" : ""}><span class="farbe" style="background:${g.farbe}"></span>${g.name} <small>(Gr. ${g.nr})</small></label>`;
    }
    return h + "</div>";
  }

  _gruppeSchalten(e) {
    const c = e.target.closest("input[data-gruppe]"); if (!c) return;
    this.sichtbar[c.dataset.gruppe] = c.checked; this._zeichneAlles();
  }

  _gruppenKnopf(e) {
    const b = e.target.closest("button[data-g-alle]"); if (!b || !this.erg || this.erg.fehler) return;
    for (const g of this.erg.gruppen) this.sichtbar[g.name] = b.dataset.gAlle === "1" || (b.dataset.gAlle === "ueb" ? g.ueb : b.dataset.gAlle === "frei" ? !g.ueb : false);
    this.id("gruppen").innerHTML = this._gruppenHtml(this.erg); this._zeichneAlles();
  }

  /** Kennwerte je Bauteil: Dicke, Flächen und Volumen der Mittelflächen (Überlappungen sind mehrfach enthalten). */
  _kennwerte(erg, m) {
    let h = `<h3>Kennwerte ${infoBtn(this.infoKey)}</h3><table><tr><th>Bauteil</th><th>t [m]</th><th>A frei [m²]</th><th>A Überl. [m²]</th><th>V [m³]</th><th>davon Überl. [m³]</th></tr>`;
    for (const b of erg.bauteile) h += `<tr><td>${b.name}</td><td>${fmt(b.t, 2)}</td><td>${fmt(b.aFrei, 2)}</td><td>${fmt(b.aUeb, 2)}</td><td>${fmt((b.aFrei + b.aUeb) * b.t, 2)}</td><td>${fmt(b.aUeb * b.t, 2)}</td></tr>`;
    h += `<tr><td><b>Summe</b></td><td></td><td></td><td></td><td><b>${fmt(erg.v, 2)}</b></td><td>${fmt(erg.vUeb, 2)}</td></tr></table>`;
    h += `<p class="hinweis">V = Fläche der Mittelfläche · Dicke. In den Überlappungsbereichen ist Beton mehrfach erfasst; das Volumen des Schalenmodells (Gewicht bei γ = ${fmt(m.gamma, 1)} kN/m³: ${fmt(erg.g, 0)} kN) ist daher größer als das des tatsächlichen Bauteils.</p>`;
    for (const t of erg.info || []) h += `<p class="hinweis">${t}</p>`;
    for (const t of erg.hinweise) h += `<p class="fehler">${t}</p>`;
    return h;
  }

  /** Koordinatentabellen je Bauteil: Punkte und Flächen (Auszug für andere Programme) */
  _tabellen(erg) {
    const art = this.modell().zachse;
    let h = `<p class="hinweis">Koordinaten in Sofistik-Achsen (${art === "aus" ? "z nach oben" : "z nach unten"}), wie in der SPT-Ausgabe.</p>`;
    erg.bauteile.forEach((b, i) => {
      h += `<h4 class="koord-titel">${b.name} <small>t = ${fmt(b.t, 2)} m</small></h4>`;
      h += `<table class="koord"><tr><th colspan="3" style="text-align:left">Punkte</th><th><button type="button" class="kopieren" data-teil="${i}" data-art="punkte">Kopieren</button></th></tr>`;
      h += "<tr><th>Nr</th><th>X [m]</th><th>Y [m]</th><th>Z [m]</th></tr>";
      for (const p of b.punkte) h += `<tr class="pkt" data-nr="${p.nr}"><td>${p.nr}</td>${ModellSeite.sofiKoord([p.x, p.y, p.z], art).map(v => `<td>${fmt(v, 3)}</td>`).join("")}</tr>`;
      h += "</table>";
      h += `<table class="koord"><tr><th colspan="3" style="text-align:left">Flächen</th><th><button type="button" class="kopieren" data-teil="${i}" data-art="flaechen">Kopieren</button></th></tr>`;
      h += "<tr><th>Nr</th><th>Gruppe</th><th>Punkte</th><th>A [m²]</th></tr>";
      for (const f of b.flaechen) h += `<tr class="${f.ueb ? "ueb" : ""}"><td>${f.nr}</td><td style="text-align:left;white-space:normal">${f.gruppe} (${f.grp})${f.mit ? `<br><small>überlappt mit ${f.mit}</small>` : ""}</td><td>${f.pn.join(" ")}</td><td>${fmt(f.A, 2)}</td></tr>`;
      h += "</table>";
    });
    if (erg.lager && erg.lager.length) {
      h += `<h4 class="koord-titel">Lagerpunkte</h4><table class="koord"><tr><th>Nr</th><th>X [m]</th><th>Y [m]</th><th>Z [m]</th><th>Anschluss</th></tr>`;
      for (const l of erg.lager) h += `<tr><td>${l.nr}</td>${ModellSeite.sofiKoord([l.x, l.y, l.z], art).map(v => `<td>${fmt(v, 3)}</td>`).join("")}<td>${l.mittig ? "Wandpunkt" : `starr an ${l.ref}`}</td></tr>`;
      h += "</table>";
    }
    return h;
  }

  /** Klick auf eine Punktzeile markiert den Punkt in den Zeichnungen, Klick auf „Kopieren“ kopiert die Tabelle. */
  _klick(e) {
    const kb = e.target.closest("button.kopieren");
    if (kb) { this._kopiere(Number(kb.dataset.teil), kb.dataset.art); return; }
    const z = e.target.closest("tr.pkt");
    if (!z) return;
    const nr = Number(z.dataset.nr);
    this.sel = this.sel === nr ? null : nr;
    this._zeichneAlles(); this._markiere();
  }

  _markiere() {
    document.querySelectorAll(`#${this.p}tabellen tr.pkt`).forEach(r => r.classList.toggle("gewaehlt", Number(r.dataset.nr) === this.sel));
  }

  /**
   * Modellkoordinaten (z nach oben) → Sofistik-Koordinaten (z nach unten). Es wird gedreht, nicht gespiegelt, damit das System
   * rechtshändig bleibt: um die X-Achse (y und z kehren das Vorzeichen) oder um die Y-Achse (x und z kehren das Vorzeichen).
   * @param {number[]} p [x, y, z], @param {string} art "x" | "y" | "aus"
   */
  static sofiKoord([x, y, zz], art) {
    return art === "x" ? [x, -y, -zz] : art === "y" ? [-x, y, -zz] : [x, y, zz];
  }

  /** Richtungen der Sofistik-Achsen X, Y, Z im Modell (z nach oben); die Umrechnung ist ihre eigene Umkehrung (nur Vorzeichenwechsel). */
  static sofiAchsen(art) {
    return { X: ModellSeite.sofiKoord([1, 0, 0], art), Y: ModellSeite.sofiKoord([0, 1, 0], art), Z: ModellSeite.sofiKoord([0, 0, 1], art) };
  }

  /**
   * SOFiMSHC-Eingabe: Punkte (SPT) -> Umrandungslinien (SLN) -> Strukturflächen (SAR).
   * Jede Fläche wird über ihre Randkanten beschrieben; gemeinsam genutzte Kanten eines Bauteils sind nur einmal als SLN
   * vorhanden und werden in der Umrandung (SARB TYP AUS NL) ohne Vorzeichen angegeben (Sofistik meldet bei negativen
   * Liniennummern „Boundary curves of structural area are incorrect“).
   * @param {Array} bauteile Auswahl der Bauteile (Nummern der Linien beziehen sich auf das Gesamtmodell)
   * @returns {{spt:string[], sln:string[], sar:string[]}}
   */
  _sofi(bauteile) {
    const m = this.modell(), z = v => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4);
    const linien = new Map();                       // Bauteil -> {schluessel "a-b": Nr}, Reihenfolge der Anlage
    let fort = 0;
    const nummer = (b, k) => (m.nummer === "fort" ? ++fort : Math.floor(b.punkte[0].nr / 100) * 100 + k);
    const linienGlobal = new Map();                 // gemeinsame Kante zweier Bauteile erhält eine einzige Linie
    for (const b of this.erg.bauteile) {
      const tab = new Map(); let k = 0;
      for (const f of b.flaechen.filter(f => f.pn.length >= 3)) f.pn.forEach((a, i) => {
        const e = f.pn[(i + 1) % f.pn.length];
        if (!tab.has(`${a}-${e}`) && !tab.has(`${e}-${a}`)) {
          const sk = a < e ? `${a}-${e}` : `${e}-${a}`;
          if (!linienGlobal.has(sk)) linienGlobal.set(sk, nummer(b, ++k));
          tab.set(`${a}-${e}`, linienGlobal.get(sk));
        }
      });
      linien.set(b, tab);
    }
    // Starre Kopplung (SLNS) der Wandenden: Linien gleicher Höhenlage paarweise; beide von unten nach oben gerichtet, da SOFiSTiK
    // beide Linien gleich unterteilt und die Knoten in Linienrichtung einander zuordnet. Die Partnerlinie steht vor der gekoppelten Linie.
    const koppel = new Map(), richtung = new Map();                              // Liniennummer → Partnerlinie bzw. [unterer, oberer Punkt]
    for (const k of this.erg.kopplungen || []) {
      const kanten = (name, q) => {
        const b = this.erg.bauteile.find(x => x.name === name), pkt = new Map(this.erg.knoten.map(p => [String(p.nr), p])), aus = [];
        for (const [key, nr] of linien.get(b)) {
          const [p1, p2] = key.split("-").map(n => pkt.get(n));
          if ([p1, p2].every(p => Math.hypot(p.x - q[0], p.y - q[1]) < 0.035)) aus.push({ nr, u: p1.z < p2.z ? p1 : p2, o: p1.z < p2.z ? p2 : p1 });
        }
        return aus;
      };
      const ka = kanten(k.a, k.pa);
      for (const l of kanten(k.b, k.pb)) {
        const p = ka.find(x => Math.abs(x.u.z - l.u.z) < 1e-5 && Math.abs(x.o.z - l.o.z) < 1e-5);
        if (!p) { console.warn(`Starrkopplung: keine Partnerlinie zu SLN ${l.nr}`); continue; }
        koppel.set(l.nr, p.nr); richtung.set(l.nr, [l.u.nr, l.o.nr]); richtung.set(p.nr, [p.u.nr, p.o.nr]);
      }
    }
    const spt = [], sln = [], sar = [];
    const sptAus = new Set(), slnAus = new Set();
    const kammerK = new Map((this.erg.kammerKopplung || []).map(k => [k.kammer, k.wand]));   // Kammerwand-Punkt → Wandkopfpunkt
    for (const b of bauteile) {
      const tab = linien.get(b);
      for (const nr of [...new Set(b.flaechen.flatMap(f => f.pn))].sort((x, y) => x - y)) {   // jeder Punkt nur einmal
        if (sptAus.has(nr)) continue; sptAus.add(nr);
        const p = this.erg.knoten.find(q => q.nr === nr);
        spt.push(`SPT ${p.nr} ${ModellSeite.sofiKoord([p.x, p.y, p.z], m.zachse).map(z).join(" ")}`);
        if (kammerK.has(nr)) spt.push(`SPTP KF REF ${kammerK.get(nr)}`);            // starre Kopplung direkt nach dem Punkt
      }
      sln.push(`// ${b.name}`);
      for (const [key, nr] of tab) {
        if (slnAus.has(nr)) continue; slnAus.add(nr);
        const [a, e] = richtung.get(nr) || key.split("-");
        sln.push(`SLN ${nr} ${a} ${e}`);
        if (koppel.has(nr)) sln.push(`SLNS FIX KF REFT >SLN REF ${koppel.get(nr)}`);          // starre Kopplung in der Versatzachse
      }
      sar.push(`// ${b.name} (t = ${(+b.t.toFixed(3))} m)`);
      for (const f of b.flaechen.filter(f => f.pn.length >= 3)) {
        const rand = f.pn.map((a, i) => {
          const e = f.pn[(i + 1) % f.pn.length];
          return tab.has(`${a}-${e}`) ? tab.get(`${a}-${e}`) : tab.get(`${e}-${a}`);       // Linienrichtung bestimmt Sofistik selbst: keine Vorzeichen
        });
        // SAR-Attribute: Material (MNR, MBW), Dicke, Bezeichnung, Gruppe; Bettung (CB/CT) nur bei gebetteten Bauteilen; optional regelmäßige Vernetzung
        const gebettet = m.sofBett && /^(Bodenplatte|Sohlplatte|Fundament)/.test(b.name);
        const teile = [`SAR NR ${f.nr}`, m.sofMnr ? `MNR ${m.sofMnr}` : "", m.sofMbw ? `MBW ${m.sofMbw}` : "", `T ${+(f.t * 1000).toFixed(1)}[mm]`, `BEZ '${ModellSeite.bezeichnung(f.gruppe)}'`, `GRP ${f.grp}`,
          gebettet && m.sofCB ? `CB ${m.sofCB}` : "", gebettet && m.sofCT ? `CT ${m.sofCT}` : "", m.sofMctl ? "MCTL REGM" : ""];
        sar.push(teile.filter(Boolean).join(" "), `SARB TYP AUS NL ${rand.join(",")}`);
      }
    }
    if (bauteile === this.erg.bauteile && this.erg.lager && this.erg.lager.length) {   // Lagerpunkte nur bei Ausgabe des Gesamtmodells
      spt.push("// Lagerpunkte auf OK Widerlagerwand");
      for (const l of this.erg.lager) {
        if (l.mittig) { spt.push(`// ${l.name} = SPT ${l.nr}`); continue; }
        spt.push(`SPT ${l.nr} ${ModellSeite.sofiKoord([l.x, l.y, l.z], m.zachse).map(z).join(" ")} BEZ '${l.name}'`, `SPTP KF REF ${l.ref}`);
      }
    }
    return { spt, sln, sar };
  }

  /** Programmkopf von SOFiMSHC: Ausgabesteuerung, räumliches System (Eigengewicht in +z, z nach unten) und Steuerwerte für die Vernetzung. */
  _sofiKopf(m) {
    const w = (v, std) => (m[v] || std), z = (code, kommentar) => code.padEnd(38) + "$ " + kommentar;
    const tol = w("sofTol", "0.01"), gdiv = w("sofGdiv", "100000");
    return ["+PROG SOFIMSHC urs:1", "KOPF Modellierung",
      z("ECHO OPT GEOM WERT EXTR", "Ausgabesteuerung: Geometrie (Struktur)"),
      z(`SYST ART RAUM GDIV ${gdiv} GDIR POSZ`, `räumliches System (3D); Eigengewicht in z-Richtung; Gruppendivisor = ${gdiv}`),
      z(`STEU OPT MESH ${w("sofMesh", "1.0")}`, "Vernetzung eines Stabtragwerks; evtl. verringern, damit keine Zwischenelemente erzeugt werden"),
      z(`STEU OPT HMIN ${w("sofHmin", "0.5")}`, "Festlegung der globalen Netzdichte [m]"),
      z("STEU OPT DELN WERT 0", "Löschen von unbenutzten Strukturpunkten und Strukturlinien: aus"),
      z(`STEU OPT TOLG ${tol}`, "Verschneidungsgrenze [m]; WERT NICHT NEGATIV SETZEN!!!"),
      z(`STEU OPT TOLN ${tol}`, "Toleranz für Knoten [m]")];
  }

  /** Text für die Zwischenablage: Punkte bzw. Flächen als Tabelle oder SOFiMSHC (Punkte: SPT; Flächen: SLN + SAR; komplett: Eingabeblock). */
  _text(bauteile, art) {
    const m = this.modell();
    const z = (v, k) => { const s = v.toFixed(k); return m.fmt === "tab" && m.dez === "komma" ? s.replace(".", ",") : s; };
    if (m.fmt === "spt") {
      const s = this._sofi(bauteile);
      if (art === "punkte") return s.spt.join("\n");
      if (art === "flaechen") return [...s.sln, ...s.sar].join("\n");
      return [...this._sofiKopf(m), "", ...s.spt, "", ...s.sln, "", ...s.sar, "", "ENDE"].join("\n");
    }
    if (art === "flaechen") return bauteile.flatMap(b => b.flaechen.map(f => [f.nr, f.grp, z(f.t, 3), ...f.pn].join("\t"))).join("\n");
    const zusatz = bauteile === this.erg.bauteile ? [{ punkte: (this.erg.lager || []).filter(l => !l.mittig) }] : [];
    return [...bauteile, ...zusatz].flatMap(b => b.punkte.map(p => [p.nr, ...ModellSeite.sofiKoord([p.x, p.y, p.z], m.zachse).map(v => z(v, 4))].join("\t"))).join("\n");
  }

  async _kopiere(i, art) {
    if (!this.erg || this.erg.fehler) return;
    const text = this._text(i === null ? this.erg.bauteile : [this.erg.bauteile[i]], art), st = this.id("kopiert");
    const ok = await kopiereText(text);
    st.textContent = ok ? `${text.split("\n").length} Zeilen kopiert.` : "Kopieren nicht möglich – Browser blockiert die Zwischenablage.";
  }
}

/** Reiter „Widerlager“ */
class ModellierungSeite extends ModellSeite {
  static FELDER = ["mo-swW", "mo-swEinh", "mo-vsAn", "mo-vsE", "mo-vsRicht", "mo-vsY", "mo-vsL", "mo-fwLm", "mo-fwUAn", "mo-fwUEnde", "mo-lagY", "mo-lagA", "mo-bpModus", "mo-bpUeS", "mo-bpUeV", "mo-bpUeH", "mo-bpMittig", "mo-bpRandM", "mo-bpRandP", "mo-bpB", "mo-bpD", "mo-bpLv", "mo-bpLh", "mo-wwT", "mo-wwH", "mo-wwB", "mo-kwAn", "mo-kwT", "mo-kwH", "mo-kwBue", "mo-kwX",
    "mo-fwAn", "mo-fwL", "mo-fwT", "mo-fwH1", "mo-fwH2", "mo-fwW", "mo-fwX", "mo-gamma", "mo-zref", "mo-xrichtung", "mo-nummer", "mo-fmt", "mo-dez", "mo-sofMnr", "mo-sofMbw", "mo-sofBett", "mo-sofCB", "mo-sofCT", "mo-sofMctl",
    "mo-zachse", "mo-sofHmin", "mo-sofTol", "mo-sofMesh", "mo-sofGdiv"];

  constructor() {
    super({ p: "mo-", sektion: "modellierung", schluessel: "modellierung-slots-2", felder: ModellierungSeite.FELDER, beispiel: ModellierungSeite.BEISPIEL,
      rechner: m => Widerlager.berechne(m), info: "modWiderlager", erkennung: "bpB" });
    // Einheitenwechsel gon ↔ Grad: eingegebenen Kreuzungswinkel umrechnen, damit die Geometrie gleich bleibt
    this._on("swEinh", "change", () => {
      const e = this.id("swEinh").value, w = this.id("swW"), v = parseFloat(w.value);
      if (Number.isFinite(v) && this._swEinh && this._swEinh !== e) {
        w.value = String(+(e === "grad" ? v * 0.9 : v / 0.9).toFixed(6));
        this.aktualisiere();
      }
      this._swEinh = e;
    });
  }

  /** Laden merkt sich zusätzlich die Winkeleinheit (für die Umrechnung beim Einheitenwechsel). */
  lade(m) {
    super.lade(m);
    this._swEinh = this.id("swEinh") ? this.id("swEinh").value : "gon";
  }

  /** Parameter (Schlüssel ohne Präfix) */
  static BEISPIEL() {
    return { swW: 100, swEinh: "gon", vsAn: false, vsE: 1.5, vsRicht: "winkel", vsY: 0, vsL: 0, fwLm: NaN, fwUAn: NaN, fwUEnde: NaN, lagY: "", lagA: NaN, bpModus: "masse", bpUeS: 0.5, bpUeV: 1.5, bpUeH: 0.5, bpMittig: true, bpRandM: 0.5, bpRandP: 0.5, bpB: 12, bpD: 1.5, bpLv: 1.5, bpLh: 4.5, wwT: 2, wwH: 6, wwB: 10.5, kwAn: "ja", kwT: 0.6, kwH: 2, kwBue: false, kwX: NaN,
      fwAn: "beide", fwL: 4.5, fwT: 0.8, fwH1: 8, fwH2: 3, fwW: 0, fwX: NaN, gamma: 25, zref: "uk", xrichtung: "hinten", nummer: "element", fmt: "spt", dez: "komma", sofMnr: "1", sofMbw: "", sofBett: false, sofCB: "", sofCT: "", sofMctl: false,
      zachse: "x", sofHmin: "0.5", sofTol: "0.01", sofMesh: "1.0", sofGdiv: "100000" };
  }
}

/** Reiter „Rahmen“: Vollrahmen und Halbrahmen */
class RahmenSeite extends ModellSeite {
  static FELDER = ["ra-art", "ra-W", "ra-H", "ra-L", "ra-tw", "ra-dD", "ra-dS", "ra-so", "ra-fh", "ra-fa", "ra-fi",
    "ra-gamma", "ra-zref", "ra-nummer", "ra-fmt", "ra-dez", "ra-sofMnr", "ra-sofMbw", "ra-sofBett", "ra-sofCB", "ra-sofCT", "ra-sofMctl",
    "ra-zachse", "ra-sofHmin", "ra-sofTol", "ra-sofMesh", "ra-sofGdiv"];

  constructor() {
    super({ p: "ra-", sektion: "rahmen", schluessel: "rahmen-slots-2", felder: RahmenSeite.FELDER, beispiel: RahmenSeite.BEISPIEL,
      rechner: m => Rahmenbauwerk.berechne(m), info: "modRahmen", erkennung: "W" });
  }

  static BEISPIEL() {
    return { art: "voll", W: 8, H: 5, L: 12, tw: 0.8, dD: 0.9, dS: 0.9, so: 0, fh: 1.2, fa: 0.5, fi: 0.5,
      gamma: 25, zref: "uk", nummer: "element", fmt: "spt", dez: "komma", sofMnr: "1", sofMbw: "", sofBett: false, sofCB: "", sofCT: "", sofMctl: false,
      zachse: "x", sofHmin: "0.5", sofTol: "0.01", sofMesh: "1.0", sofGdiv: "100000" };
  }
}
