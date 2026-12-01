"use strict";

/**
 * aqua.js - Materialdefinition für Sofistik AQUA (Norm, Einheiten, Beton, Betonstahl) als kopierbarer Eingabeblock.
 *
 * Reihenfolge: AquaMaterial (Berechnung und Text, ohne Oberfläche) → AquaSeite (Eingabefelder, Anzeige, Kopieren, Speicherplätze).
 */

/** Berechnung und Aufbau des AQUA-Textes aus den Eingabewerten. */
class AquaMaterial {
  /** Betonfestigkeitsklassen [fck, fck,cube] nach EN 1992-1-1 */
  static BETONKLASSEN = [[12, 15], [16, 20], [20, 25], [25, 30], [30, 37], [35, 45], [40, 50], [45, 55], [50, 60], [55, 67], [60, 75], [70, 85], [80, 95], [90, 105]];

  /** Ermüdungsfestigkeit ffat = 0,85 · 1,0 · fck/1,5 · (1 − fck/250) in N/mm² */
  static ffat(fck) { return 0.85 * 1.0 * fck / 1.5 * (1 - fck / 250); }

  /** Rechtsbündig aufgefüllte Zeile mit Kommentar ab Spalte `spalte` */
  static _zeile(code, kommentar, spalte = 48) { return kommentar ? code.padEnd(spalte) + kommentar : code; }

  /**
   * @param {object} m Eingabewerte (Schlüssel wie die Feld-IDs ohne Präfix „aq-“)
   * @returns {{fehler:string}|{text:string, ffat:number, klasse:string}}
   */
  static erzeuge(m) {
    const fck = parseFloat(m.betoKl), kl = AquaMaterial.BETONKLASSEN.find(k => k[0] === fck);
    if (!kl) return { fehler: "Betonfestigkeitsklasse wählen." };
    if (![m.betoNr, m.stahlNr, m.stahlFy].every(v => v > 0)) return { fehler: "Beton-Nr., Stahl-Nr. und Streckgrenze müssen größer als 0 sein." };
    if (!m.norm || !m.normDatei) return { fehler: "Norm und Normdatei angeben." };
    const z = AquaMaterial._zeile, klasse = `C${kl[0]}/${kl[1]}`, ffat = AquaMaterial.ffat(fck);
    const zeilen = [
      "+PROG AQUA urs:1",
      "KOPF Norm, Material",
      z("ECHO OPT  VOLL        WERT NEIN", "// alles ausgeben: aus", 54),
      z("ECHO OPT  QUER        WERT JA", "// Ausgabesteuerung für Querschnitt: normal", 54),
      z("ECHO OPT  MAT         WERT JA", "// Ausgabesteuerung für Material: normal", 54),
      z("ECHO OPT  PICT        WERT Extr         VAL2 1", "// 'schönes Querschnittsbild' (senkrecht; mit Schraffur)", 54),
      "",
      z(`NORM '${m.norm}' '${m.normDatei}' COUN ${m.coun} CAT '${m.cat}'`, "// WIND '2' SNOW '1' Fußgänger 'A', Autobahn 'B' Bahn 'C'", 55),
      z(`SEIT UNIE ${m.unie}           UNIA ${m.unia}`, "// Einheitensystem = 2 = deutscher Stahlbau (Querschnitte in mm, cm²)", 55),
      "",
      z(`BETO NR ${m.betoNr}  ART C ${fck} BEZ '${klasse}'${m.ffat ? ` !ffat ${ffat.toFixed(2)}` : ""}`, "// ffat= 0.85 x 1.0 x fck/1,5 x (1 - fck/250)", 64),
      "",
      z(`STAH NR ${m.stahlNr} ART B ${m.stahlFy}  BEZ '${m.stahlBez}'    ALFA ${m.alfa}`, `$ Material Nr.${m.stahlNr}: Betonstahl ${m.stahlBez}`, 64),
      "",
      "ENDE",
    ];
    return { text: zeilen.join("\n"), ffat, klasse };
  }
}

/** Reiter „Material (AQUA)“: Eingabefelder, Vorschau des Blocks, Kopieren, Speicherplätze, Rückgängig. */
class AquaSeite {
  static FELDER = ["aq-betoKl", "aq-betoNr", "aq-ffat", "aq-stahlNr", "aq-stahlFy", "aq-stahlBez", "aq-alfa",
    "aq-norm", "aq-normDatei", "aq-coun", "aq-cat", "aq-unie", "aq-unia"];

  /** Standardwerte (Schlüssel ohne Präfix) */
  static BEISPIEL() {
    return { betoKl: "50", betoNr: 1, ffat: true, stahlNr: 10, stahlFy: 500, stahlBez: "BSt 500S", alfa: "1.0E-5",
      norm: "DIN", normDatei: "en1992-2004", coun: 49, cat: "C", unie: 2, unia: 2 };
  }

  constructor() {
    // Auswahlliste der Betonklassen aus der Tabelle der Berechnungsklasse füllen (eine Quelle)
    document.getElementById("aq-betoKl").innerHTML = AquaMaterial.BETONKLASSEN.map(k => `<option value="${k[0]}">C${k[0]}/${k[1]}</option>`).join("");
    AquaSeite.FELDER.forEach(id => document.getElementById(id).addEventListener("input", () => this.aktualisiere()));
    document.getElementById("aq-beispiel").addEventListener("click", () => { this.lade(AquaSeite.BEISPIEL()); this.aktualisiere(); });
    document.getElementById("aq-kopieren").addEventListener("click", () => this._kopiere());
    this.speicher = new ModellSpeicher(document.getElementById("aq-slots"), "aqua-slots-1", 6, {
      holen: () => this.modell(),
      setzen: m => { this.lade(m); if (this.verlauf) this.verlauf.neu(); this.aktualisiere(); },
    });
    const start = this.speicher.start();
    this.lade(start && start.betoKl !== undefined ? start : AquaSeite.BEISPIEL());
    this.verlauf = new Verlauf({
      holen: () => JSON.stringify(this.modell()),
      setzen: t => { this.lade(JSON.parse(t)); this.aktualisiere(); },
    });
    this.aktualisiere();
  }

  /** Liest alle Felder (Zahlenfelder: leer = NaN) */
  modell() {
    const m = {};
    for (const id of AquaSeite.FELDER) {
      const e = document.getElementById(id), k = id.slice(3);
      m[k] = e.type === "checkbox" ? e.checked : e.type === "text" ? e.value.trim() : e.tagName === "SELECT" ? e.value : (e.value === "" ? NaN : parseFloat(e.value));
    }
    return m;
  }

  /** Schreibt die Werte in die Felder (fehlende Werte: Standard) */
  lade(m) {
    const d = AquaSeite.BEISPIEL();
    for (const id of AquaSeite.FELDER) {
      const k = id.slice(3), v = m[k] !== undefined && m[k] !== null ? m[k] : d[k], el = document.getElementById(id);
      if (el.type === "checkbox") el.checked = v === true || v === "true";
      else el.value = Number.isFinite(v) || typeof v === "string" ? String(v) : "";
    }
  }

  zeige() { Kopfleiste.setze(this.verlauf); this.aktualisiere(); }

  aktualisiere() {
    if (this.speicher) this.speicher.sichern();
    const erg = AquaMaterial.erzeuge(this.modell()), box = document.getElementById("aq-text");
    this.text = erg.fehler ? "" : erg.text;
    box.textContent = erg.fehler ? erg.fehler : erg.text;
    box.classList.toggle("fehler", !!erg.fehler);
    document.getElementById("aq-info").textContent = erg.fehler ? "" : `Beton ${erg.klasse}: ffat = ${fmt(erg.ffat, 2)} N/mm²`;
    if (this.verlauf) this.verlauf.merke();
  }

  async _kopiere() {
    if (!this.text) return;
    const ok = await kopiereText(this.text);
    document.getElementById("aq-kopiert").textContent = ok ? `${this.text.split("\n").length} Zeilen kopiert.` : "Kopieren nicht möglich – Browser blockiert die Zwischenablage.";
  }
}
