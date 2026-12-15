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
const BEREICHE = {
  modellierung: { titel: "Widerlager", sektion: "modellierung" },
  rahmen: { titel: "Rahmen", sektion: "rahmen" },
  aqua: { titel: "Material (AQUA)", sektion: "aqua" },
  sofistik: { titel: "SOFiSTiK-Auswertungen", sektion: "sofistik" },
  querschnitte: { titel: "Querschnitte", sektion: "querschnitte" },
  system: { titel: "System (3D)", sektion: "system" },
};

class App {
  constructor() {
    Kopfleiste.init();
    Sichtbarkeit.init();
    this.seiten = { modellierung: new ModellierungSeite(), rahmen: new RahmenSeite(), aqua: new AquaSeite(), sofistik: { zeige() {} }, querschnitte: new QuerschnittSeite(), system: new SystemSeite() };
    this.info = new InfoPanel();
    // verschiebbare Spaltentrenner zwischen Eingabe und Ergebnissen
    document.querySelectorAll("section.seite").forEach(sec => new Spaltentrenner(sec));
    window.addEventListener("hashchange", () => this.ausAdresse());
    this.ausAdresse();
  }

  /** Bereich aus dem URL-Fragment lesen und anzeigen (Standard: Widerlager). */
  ausAdresse() {
    let name = location.hash.replace("#", "");
    if (!BEREICHE[name]) name = "modellierung";
    const b = BEREICHE[name];
    Kopfleiste.setze(null);                                   // Seite setzt ihren Verlauf in zeige() wieder
    document.querySelectorAll(".seite").forEach(s => s.classList.toggle("aktiv", s.id === "tab-" + b.sektion));
    document.getElementById("bereich-titel").textContent = "› " + b.titel;
    document.title = `${b.titel} – Sofistik-Modellierung`;
    window.scrollTo(0, 0);
    this.seiten[name].zeige();                                // Zeichenflächen sind erst jetzt sichtbar
  }
}

window.addEventListener("DOMContentLoaded", () => new App());
