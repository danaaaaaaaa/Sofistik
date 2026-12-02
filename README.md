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
Eingabeformat: Zwei getrennte Textfelder. Feld 1 nimmt mehrere Lastfälle im Schema `LF LF-Name KNOT X [m] Y [m] Z [m] u-Z [mm]` auf. Die Knotendaten werden anhand der LF-Nummer automatisch gruppiert; LF-Name darf Leerzeichen enthalten. Feld 2 enthält die gemeinsame Elementtabelle `QUAD Knot1 Knot2 Knot3 Knot4`. Jeder Lastfall wird unabhängig mit denselben Elementverknüpfungen und Suchparametern ausgewertet. Die App zeigt den maßgebenden Lastfall in der Übersicht; über das Auswahlfeld lassen sich die Einzelergebnisse samt Grafik und Eckpunkt-Herkunft ansehen. Das Beispiel enthält zwei kleine Lastfälle. `uz` wird in originalen QUAD4-Elementen mit bilinearen isoparametrischen Formfunktionen ausgewertet. Elemente ohne vollständige Knotenzuordnung je Lastfall werden übersprungen. Die Suche der Rechtecklage bleibt rasterbasiert; die Schrittweite beeinflusst die Lagegenauigkeit und Rechenzeit. Die Auswertung bildet die exportierten Knotenwerte und QUAD4-Interpolation ab; sie ist keine unabhängige Prüfung der Modellierung oder der normativen Nachweisführung.


Mehrlastfall-Eingabe: Knotendaten werden nach LF getrennt ausgewertet. Die QUAD-Elementtabelle ist gemeinsam und wird einmal eingelesen; dieselbe Elementtopologie wird je Lastfall mit dessen Knotenergebnissen verknüpft.


Mehrlastfall-Eingabe: Knotentabelle mit LF, LF-Name, KNOT, X, Y, Z und u-Z; die QUAD-Elementtabelle wird einmal eingegeben und unverändert für alle Lastfälle verwendet.
