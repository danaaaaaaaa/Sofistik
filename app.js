"use strict";

/**
 * app.js - Start der Sofistik-Modellierung: Navigation über die Adresse (#modellierung = Widerlager, #rahmen = Rahmen, #aqua = Material).
 * Die Seiten selbst (Widerlager, Rahmen, 3D-Ansicht, SOFiMSHC-Ausgabe) stehen in modellierung.js.
 */

/** Skaliert ein Canvas auf Bildschirmauflösung, leert es und liefert {g, w, h}. */
function canvasVorbereiten(cv) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

/** Bereiche: Titel und zugehörige Seite (Sektion im HTML). */
const MODULE = {
  generierung: "Modellcodegenerierung",
  codeauswertung: "Modellcodeauswertung",
  ergebnisse: "Ergebnisauswertung",
};
const BEREICHE = {
  start: { titel: "Start", sektion: "start", modul: null },
  modellierung: { titel: "Widerlager", sektion: "modellierung", modul: "generierung" },
  rahmen: { titel: "Rahmen", sektion: "rahmen", modul: "generierung" },
  aqua: { titel: "Material (AQUA)", sektion: "aqua", modul: "generierung" },
  querschnitte: { titel: "Querschnitte", sektion: "querschnitte", modul: "codeauswertung" },
  system: { titel: "System (3D)", sektion: "system", modul: "codeauswertung" },
  sofistik: { titel: "Verwindung", sektion: "sofistik", modul: "ergebnisse" },
};

class App {
  constructor() {
    Kopfleiste.init();
    Sichtbarkeit.init();
    // Navigation sofort aktivieren: Ein Fehler beim Start eines einzelnen Moduls
    // darf die Startseite und die übrigen Module nicht unbedienbar machen.
    this.seiten = { start: { zeige() {} } };
    window.addEventListener("hashchange", () => this.ausAdresse());
    this.ausAdresse();

    const init = (name, factory) => {
      try { this.seiten[name] = factory(); }
      catch (e) {
        console.error(`Modul „${name}“ konnte nicht initialisiert werden:`, e);
        this.seiten[name] = { zeige: () => {
          const box = document.getElementById(name === "system" ? "sys-fehler" : `tab-${name}`);
          if (box) box.innerHTML = `<div class="qs-fehler"><strong>Dieses Modul konnte nicht gestartet werden.</strong><br>${String(e && e.message || e).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}</div>`;
        } };
      }
    };
    init("modellierung", () => new ModellierungSeite());
    init("rahmen", () => new RahmenSeite());
    init("aqua", () => new AquaSeite());
    init("sofistik", () => ({ zeige() {} }));
    init("querschnitte", () => new QuerschnittSeite());
    init("system", () => new SystemSeite());
    init("start", () => ({ zeige() {} }));
    try { this.info = new InfoPanel(); } catch (e) { console.error("InfoPanel konnte nicht initialisiert werden:", e); }
    // verschiebbare Spaltentrenner zwischen Eingabe und Ergebnissen
    document.querySelectorAll("section.seite:not(.start)").forEach(sec => { try { new Spaltentrenner(sec); } catch (e) { console.error("Spaltentrenner konnte nicht initialisiert werden:", e); } });
    this.ausAdresse();
  }

  /** Bereich aus dem URL-Fragment lesen und anzeigen (Standard: Widerlager). */
  ausAdresse() {
    let name = location.hash.replace("#", "");
    if (!BEREICHE[name]) name = "start";
    const b = BEREICHE[name];
    Kopfleiste.setze(null);                                   // Seite setzt ihren Verlauf in zeige() wieder
    document.querySelectorAll(".seite").forEach(s => s.classList.toggle("aktiv", s.id === "tab-" + b.sektion));
    // Navigation: nur die Reiter des aktiven Moduls zeigen, aktuelle Seite markieren
    document.querySelectorAll("#hauptnav a").forEach(a => {
      a.hidden = !b.modul || a.dataset.modul !== b.modul;
      a.classList.toggle("aktiv", a.dataset.bereich === name);
    });
    const kopf = document.getElementById("bereich-titel");
    if (kopf) kopf.textContent = b.modul ? MODULE[b.modul] : "";
    document.body.dataset.modul = b.modul || "start";
    document.title = b.modul ? `${b.titel} – ${MODULE[b.modul]} – Sofistik` : "Sofistik – Brückenbau-Werkzeuge";
    window.scrollTo(0, 0);
    const seite = this.seiten[name];
    if (seite && typeof seite.zeige === "function") seite.zeige(); // Zeichenflächen sind erst jetzt sichtbar
  }
}

window.addEventListener("DOMContentLoaded", () => new App());
