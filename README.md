# Sofistik-Modellierung – vollständiges Paket

Eigenständige Web-App zur parametrischen Modellierung und SOFiSTiK-Auswertung.

## Enthaltene Bereiche
- Widerlager-Modellierung
- Rahmen-Modellierung
- Material (AQUA)
- SOFiSTiK-Auswertungen – Verwindung
- Interaktive Grafik mit Eckpunktbeschriftungen, Zoom und Verschieben
- Live-Anzeige der erkannten Eingabezeilen
- Hintergrundberechnung über `sofistik-worker.js`

## Dateien
Alle zur Anwendung gehörenden Dateien sind in diesem Paket enthalten:
- `index.html`
- `style.css`
- `app.js`
- `modellierung.js`
- `aqua.js`
- `sofistik.js`
- `sofistik-worker.js`
- `info.js`
- `util.js`
- `slots.js`
- `verlauf.js`
- `trenner.js`
- `sichtbar.js`
- `README.md`

## Installation
1. ZIP vollständig entpacken.
2. Alle Dateien gemeinsam im selben Ordner belassen.
3. Anwendung über einen lokalen Webserver oder Webhosting öffnen.
4. `index.html` aufrufen.

Wichtig: Der Web Worker wird aus Sicherheitsgründen in vielen Browsern nicht bei direktem Öffnen über `file://` gestartet. Deshalb bitte über `http://localhost` oder eine gehostete Website öffnen.

## Verwindungsauswertung
Eingabeformat: Zwei getrennte Textfelder. Feld 1: SOFiSTiK-Knotentabelle mit KNOT, X, Y, Z und u-Z. Feld 2: QUAD-Elementtabelle mit QUAD, Knot1, Knot2, Knot3 und Knot4. Knoten-IDs müssen übereinstimmen. Das vollständige Beispiel wird über „Vollständiges Beispiel laden“ eingesetzt und enthält vier Knoten plus ein zugehöriges QUAD4. uz wird in den originalen QUAD4-Elementen mit bilinearen isoparametrischen Formfunktionen ausgewertet. Unvollständig zuordenbare QUADs werden übersprungen; die App bricht ab, wenn keine gültigen Elementflächen verbleiben. Die Suche der Rechtecklage bleibt rasterbasiert; die Schrittweite beeinflusst die Lagegenauigkeit und Rechenzeit. Die Auswertung bildet die exportierten Knotenwerte und QUAD4-Interpolation ab; sie ist keine unabhängige Prüfung der Modellierung oder der normativen Nachweisführung.
