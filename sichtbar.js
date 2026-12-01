"use strict";

/**
 * sichtbar.js - blendet Eingabefelder aus, die für die aktuelle Auswahl nicht zur Berechnung beitragen.
 *
 * Markierung im HTML (oder per JS gesetzt) mit data-nur="Regel[;Regel…]" (alle Regeln müssen erfüllt sein):
 *   feldId=wert1|wert2   Feld hat einen dieser Werte (Auswahlfelder; Kontrollkästchen: an | aus)
 *   feldId=!wert1|wert2  Feld hat keinen dieser Werte
 *   feldId=*             Feld ist nicht leer
 *   feldId=>0            Feldwert ist eine Zahl größer 0
 * Mit "||" lassen sich Alternativen verknüpfen: "a=x;b=y||c=z" = (a=x UND b=y) ODER c=z.
 * Nicht zutreffende Elemente erhalten die Klasse "nr" (nicht relevant, display: none); die Werte bleiben erhalten.
 */
class Sichtbarkeit {
  /** Aktueller Wert eines Felds als Text ("an"/"aus" bei Kontrollkästchen, "" wenn das Feld fehlt). */
  static wert(id) {
    const e = document.getElementById(id);
    if (!e) return "";
    return e.type === "checkbox" ? (e.checked ? "an" : "aus") : String(e.value);
  }

  /** Prüft eine Regelkette „id=a|b;id2=*“. */
  static erfuellt(regeln) {
    return regeln.split("||").some(gruppe => Sichtbarkeit._alle(gruppe));
  }

  /** Alle durch ";" getrennten Regeln einer Gruppe müssen zutreffen. */
  static _alle(regeln) {
    return regeln.split(";").every(r => {
      const i = r.indexOf("="); if (i < 0) return true;
      const id = r.slice(0, i).trim(), soll = r.slice(i + 1).trim(), ist = Sichtbarkeit.wert(id);
      if (soll === "*") return ist.trim() !== "";
      if (soll === ">0") return parseFloat(ist) > 0;
      if (soll.startsWith("!")) return !soll.slice(1).split("|").includes(ist);
      return soll.split("|").includes(ist);
    });
  }

  /** Wendet alle data-nur-Regeln im Dokument an. */
  static anwenden() {
    document.querySelectorAll("[data-nur]").forEach(el => el.classList.toggle("nr", !Sichtbarkeit.erfuellt(el.dataset.nur)));
  }

  /** Reagiert auf Eingaben, Klicks (Speicher, Rückgängig), Seitenwechsel und neu erzeugte Felder. */
  static init() {
    let geplant = 0;
    const los = () => { if (!geplant) geplant = requestAnimationFrame(() => { geplant = 0; Sichtbarkeit.anwenden(); }); };
    for (const ev of ["input", "change", "click", "keyup"]) document.addEventListener(ev, los, true);
    window.addEventListener("hashchange", los);
    new MutationObserver(los).observe(document.body, { childList: true, subtree: true });
    Sichtbarkeit.anwenden();
  }
}
