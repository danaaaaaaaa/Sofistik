SOFiSTiK – optimierte Web-Worker-Dateien

Dateien:
- sofistik-worker.js: optimierte Delaunay-Triangulation (deterministisch gemischte Punktreihenfolge, vorab berechnete Umkreise, effizientere Randkantenermittlung)
- sofistik.js: Hauptdatei, unverändert gegenüber der bisherigen Web-Worker-Version
- style.css: unverändert

Einbau:
1. sofistik.js ersetzen.
2. sofistik-worker.js ersetzen und im selben Ordner wie index.html ablegen.
3. style.css ist nicht zu ersetzen, liegt hier nur der Vollständigkeit halber bei.

Die Optimierung reduziert den Aufwand bei ungünstig sortierten Punktfolgen. Die Berechnung bleibt eine Delaunay-Triangulation; sie ist weiterhin von Punktverteilung und Suchraster abhängig.
