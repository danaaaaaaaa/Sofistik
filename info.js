"use strict";

/**
 * info.js - Berechnungshinweise zu den angezeigten Werten (Sofistik-Modellierung).
 *
 *  - INFO      : Datenbank (Schlüssel -> {titel, formeln, text, normen})
 *  - infoBtn() : erzeugt das HTML des Info-Symbols für einen Schlüssel
 *  - InfoPanel : Fenster, das beim Antippen eines Info-Symbols erscheint
 */

/** Hinweis am Ende jedes Info-Fensters mit Normverweisen (hier ohne Normbezug nicht angezeigt). */
const INFO_HINWEIS = "";

const INFO = {
  modWiderlager: {
    titel: "Betonwiderlager als Schalenmodell",
    formeln: [
      "Jedes Bauteil wird als Mittelfläche mit Dicke t definiert; Volumenkörper = Mittelfläche ± t/2",
      "Bodenplatte: Mittelfläche in z = d/2 über den gesamten Grundriss; Widerlagerwand: Mittelebene x = t/2, von der Mittelfläche der Bodenplatte bis OK Wand",
      "Kammerwand: Mittelebene (Vorgabe: Mitte der Widerlagerwand), ab OK Widerlagerwand; Flügelwand: Mittellinie = Außenkante um t/2 nach innen, vom Wandmittelebene bis zum freien Ende, Oberkante linear h₁ → h₂",
      "Flügelwand nach unten begrenzt: Unterkante am Anschluss und am freien Ende je über OK Bodenplatte, dazwischen geradlinig; leer = bis zur Bodenplatte",
      "Schiefwinkligkeit: Kreuzungswinkel α zwischen Brückenachse (X) und Wandachse; Wandachse um φ = 100 gon − α (bzw. 90° − α) gegen Y gedreht. Dicken und Abstände senkrecht zur Wand, Breiten entlang der Wandachse",
      "Schiefwinkliges Widerlager: Bodenplatte als Parallelogramm (Seitenkanten parallel zur Brückenachse). Wandenden von Widerlager- und Kammerwand stehen rechtwinklig zur Wandachse; liegt ein Flügel an, enden sie an der Schnittlinie mit dessen Mittelfläche (Mittelflächen reichen bis zur Mittelfläche des Nachbarn). Flügelwände mit Außenkante ab der Wandecke, Winkel bezogen auf die Brückenachse (0° = parallel)",
      "Versatz: Abschnitt +Y (Widerlager-, Kammerwand, Flügel +Y, Teil der Bodenplatte) wahlweise rechtwinklig zur Wandachse (ohne Lücke) oder parallel zur Brückenachse (Keil ohne Beton) verschoben; die Wandenden liegen in der Versatzachse und sind dort starr gekoppelt (SLNS KF)",
      "Kammerwand am Wandkopf: Unterkantenpunkte sind mit dem nächstliegenden Oberkantenpunkt der Widerlagerwand starr gekoppelt (SPTP KF, Hebelarm berücksichtigt); bei mittiger Kammerwand entfällt die Kopplung, weil die Punkte zusammenfallen",
      "Lagerpunkte auf OK Widerlagerwand: Wandpunkt in Wandmitte, sonst eigener Punkt mit starrer Kopplung (SPTP KF)",
      "V = Fläche der Mittelfläche · t; Überlappungsbereiche sind in den Bauteilen mehrfach enthalten",
    ],
    text: "Da die Mittelflächen bis zur Mittelfläche des Nachbarn reichen, liegen Teile im Volumen des Nachbarbauteils. Diese Teile werden als eigene Gruppe „<Bauteil> Überlappungsbereich“ geführt (Gruppennummer = freie Gruppe + 1), der Rest als Gruppe „<Bauteil>“. Die Gruppen lassen sich einzeln ein- und ausblenden. Der Koordinatenauszug (Punkte und Flächen) ist eine Zusatzfunktion zum Kopieren in andere Programme.",
    normen: [],
  },
  modRahmen: {
    titel: "Vollrahmen und Halbrahmen als Schalenmodell",
    formeln: [
      "Mittelflächen in den Systemlinien: Wände x = −t/2 bzw. W + t/2, Decke z = H + d/2, Sohle z = −d_S/2 (Fundamente z = −h/2)",
      "Wände reichen von der Mittelfläche der Gründung bis zur Mittelfläche der Decke",
      "Vollrahmen: Sohlplatte; Halbrahmen: je ein Fundament unter den Wänden (Überstände außen/innen)",
      "V = Fläche der Mittelfläche · t; Überlappungsbereiche sind mehrfach enthalten",
    ],
    text: "Die Anschlussbereiche der Mittelflächen werden als „<Bauteil> Überlappungsbereich“ von den freien Bereichen getrennt und sind einzeln ein- und ausblendbar. Vouten, schiefwinklige Rahmen, Flügel und Kappen sind nicht berücksichtigt.",
    normen: [],
  },
  modAqua: {
    titel: "Materialdefinition für Sofistik AQUA",
    formeln: [
      "ffat = 0,85 · 1,0 · fck / 1,5 · (1 − fck / 250)   [N/mm²]",
      "Beispiel C35/45: ffat = 0,85 · 35 / 1,5 · (1 − 35/250) = 17,06 N/mm²",
    ],
    text: "Der Block wird aus den Eingaben erzeugt und enthält Norm, Einheiten, Beton (BETO) und Betonstahl (STAH). Die Materialnummern müssen zu MNR bzw. MBW im SOFiMSHC-Auszug passen.",
    normen: [],
  },
};

/** HTML eines Info-Symbols für den Schlüssel (leer, wenn der Schlüssel unbekannt ist). */
function infoBtn(key) {
  if (!INFO[key]) { console.warn("Unbekannter Info-Schlüssel:", key); return ""; }
  return `\u2060<button type="button" class="info" data-info="${key}" aria-label="Formel und Norm anzeigen" title="Formel und Norm">i</button>`;
}

/** Fenster, das beim Antippen eines Info-Symbols Formel, Erläuterung und Normverweis zeigt. */
class InfoPanel {
  constructor() {
    this.overlay = document.createElement("div");
    this.overlay.id = "info-overlay";
    this.overlay.hidden = true;
    this.overlay.innerHTML =
      '<div id="info-panel" role="dialog" aria-modal="true" aria-labelledby="info-titel">' +
      '<button type="button" id="info-zu" aria-label="Schließen">✕</button>' +
      '<h3 id="info-titel"></h3><div id="info-inhalt"></div></div>';
    document.body.appendChild(this.overlay);

    // Ein Klick-Handler für alle Info-Symbole (auch die erst später erzeugten)
    document.addEventListener("click", e => {
      const b = e.target.closest ? e.target.closest("[data-info]") : null;
      if (b) { e.preventDefault(); this.zeige(b.dataset.info, b); return; }
      if (e.target === this.overlay || e.target.id === "info-zu") this.schliesse();
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape") this.schliesse(); });

    // Im HTML fest eingetragene Symbole bekommen eine Beschriftung für Screenreader
    document.querySelectorAll("[data-info]").forEach(b => {
      b.setAttribute("aria-label", "Formel und Norm anzeigen");
      b.title = "Formel und Norm";
    });
  }

  /** Eintrag anzeigen. */
  zeige(key, ausloeser = null) {
    const i = INFO[key];
    if (!i) return;
    this.ausloeser = ausloeser;
    document.getElementById("info-titel").innerHTML = i.titel;
    let h = (i.formeln || []).map(f => `<div class="formel">${f}</div>`).join("");
    if (i.text) h += `<p class="infotext">${i.text}</p>`;
    if (i.normen && i.normen.length) {
      h += '<p class="infokopf">Norm</p><ul class="normen">' + i.normen.map(n => `<li>${n}</li>`).join("") + "</ul>";
      h += `<p class="infohinweis">${INFO_HINWEIS}</p>`;
    }
    document.getElementById("info-inhalt").innerHTML = h;
    this.overlay.hidden = false;
    document.getElementById("info-zu").focus();
  }

  schliesse() {
    if (this.overlay.hidden) return;
    this.overlay.hidden = true;
    if (this.ausloeser && this.ausloeser.focus) this.ausloeser.focus();
  }
}
