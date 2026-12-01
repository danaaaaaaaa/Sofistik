# Sofistik-Modellierung

Eigenständige Web-App (reines HTML/JS, keine Bibliotheken, GitHub Pages, PC und iPhone) zur parametrischen Modellierung von Bauwerken als Schalenmodell mit Ausgabe für SOFiMSHC.

## Bereiche
- **Widerlager** (`#modellierung`): Bodenplatte, Widerlagerwand, Kammerwand (optional bündige Rückseite), Flügelwände.
- **Rahmen** (`#rahmen`): Vollrahmen (Sohlplatte) und Halbrahmen (Fundamente).
- **Material (AQUA)** (`#aqua`): Eingabeblock für Sofistik AQUA (Norm, Einheiten, Beton, Betonstahl) zum Kopieren.
- **SOFiSTiK-Auswertungen** (`#sofistik`): Reiter Verwindung zur Auswertung eingefügter uz-Werte auf einem 3,00 m × 1,435 m großen Rechteck. Erwartet ein vollständiges strukturiertes X/Y-Raster; bilineare Interpolation zwischen Rasterpunkten.

## Dateien
| Datei | Inhalt |
|---|---|
| `index.html` | Seitenaufbau (Widerlager, Rahmen) |
| `style.css` | Layout (aus dem Statik-Rechner übernommen) |
| `app.js` | Navigation über die Adresse, `canvasVorbereiten()` |
| `modellierung.js` | Geometrie (Schalen, Überlappungen), Zeichnung, 3D-Ansicht, SOFiMSHC-Ausgabe (SPT → SLN → SAR) |
| `aqua.js` | AQUA-Materialblock (Berechnung ffat, Text, Eingabe, Kopieren) |\n| `sofistik.js` | Verwindungsauswertung aus SOFiSTiK-Verformungswerten |
| `info.js` | Info-Fenster („i“) |
| `util.js`, `slots.js`, `verlauf.js`, `trenner.js`, `sichtbar.js` | gemeinsame Hilfen (Zahlenformat, Speicherplätze, Rückgängig, Spaltentrenner, Ein-/Ausblenden von Feldern) |

Die Hilfsdateien sind Kopien aus dem Statik-Rechner; Änderungen dort müssen bei Bedarf hier nachgezogen werden.
