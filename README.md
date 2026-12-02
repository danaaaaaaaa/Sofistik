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


## Superposition nach Einzellastfällen



## MAXIMA-Alternativgruppen
Das optionale Gruppenfeld akzeptiert den MAXIMA-Überlagerungstext. `lf 30,31 typ A1` ordnet LF 30 und 31 der Alternativgruppe A1 zu; wiederkehrendes `typ A14` wird zu derselben Gruppe zusammengeführt. Bereiche im Format `(von bis schritt)`, etwa `lf (2000 2099 1) typ A14`, werden expandiert und anschließend auf in der Knotentabelle vorhandene LF-IDs eingeschränkt. LF ohne `typ A<n>` bleiben unabhängig kombinierbar. TSB-/KBW-Faktoren werden nicht ausgewertet; Lastfallfelder werden mit Faktor 1 superponiert. MAXIMA-Einzelknotenhüllen sind keine gleichzeitigen Lastfallfelder und dürfen nicht als Einzellastfälle eingegeben werden.


## MAXIMA-Überlagerungstext als Gruppenquelle
Das Feld „MAXIMA-Überlagerungsblock / Alternativlastfallgruppen“ akzeptiert einen SOFiSTiK-MAXIMA-Textblock. Lastfälle aus Einträgen wie `lf 30,31 typ A1` werden exklusiv der Gruppe A1 zugeordnet. Wiederholte Kennungen wie `typ A10` oder `typ A14` werden zusammengeführt und bilden jeweils eine Alternativgruppe. Unterstützt werden kommaseparierte LF-Listen und inklusive Bereiche `(von bis schritt)`, z. B. `lf (2000 2099 1) typ A14`. Es werden nur LF-Nummern berücksichtigt, die auch in der Knotentabelle vorkommen; nicht vorhandene Referenzen werden in der Gruppeninfo gemeldet. MAXIMA-Zeilen ohne `typ A<n>` werden nicht als Alternativgruppe interpretiert und bleiben frei kombinierbar. Die QUAD-Elementtabelle bleibt unverändert gemeinsam. Es werden keine Faktoren angesetzt: ausgewählte Einzellastfälle werden mit Faktor 1 superponiert.


## Knotenhüllwerte zur Kontrolle
Nach der zulässigen Superpositionsauswertung zeigt die App für jeden Knoten minimale und maximale u-Z-Verschiebung über alle zulässigen Lastfallauswahlen und Alternativen. Die Übersicht enthält auch die jeweils beitragenden Lastfallnummern und kann als CSV exportiert werden. Diese knotweisen Hüllwerte sind nur ein SOFiSTiK-Kontrollvergleich: Min-/Max-Werte an verschiedenen Knoten können aus unterschiedlichen Kombinationen stammen und dürfen nicht als ein simultanes Verformungsfeld für die Verwindungsberechnung verwendet werden.


## Erkannte Lastfälle und ständige Einwirkungen
Nach dem Einlesen zeigt die App eine Übersicht der Knotentabellen-Lastfälle mit LF-Nummer, LF-Name, erkannter MAXIMA-Alternativgruppe und Kontrollkästchen „ständig“. Markierte Lastfälle werden bei jeder Kombination mit Faktor 1 addiert. In einer Alternativgruppe darf höchstens eine Alternative als ständig festgesetzt sein; bei Markierung mehrerer Alternativen derselben Gruppe meldet die Berechnung einen Fehler. Ein ständiger Lastfall ist zwingender Bestandteil der Überlagerung und kann deshalb auch einen ungünstigen Beitrag nicht einfach aus der jeweiligen Verwindungshülle herausoptimieren. Bei Knotenhüllwerten wird derselbe feste Anteil in Minimum und Maximum berücksichtigt.
