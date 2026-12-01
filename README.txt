SOFiSTiK – Web-Worker-Austauschdateien

Dateien:
- sofistik.js: aktualisierte Oberfläche; startet und überwacht den Hintergrund-Worker.
- sofistik-worker.js: führt Einlesen, Triangulation, Suchindex und Suche nach dem Maximum getrennt von der Oberfläche aus.
- style.css: unverändert übernommen; nur zur vollständigen Austauschsammlung beigefügt.

Einbau:
1. Beide JavaScript-Dateien in denselben Ordner wie index.html legen.
2. Die vorhandene sofistik.js durch diese sofistik.js ersetzen.
3. sofistik-worker.js zusätzlich neben index.html ablegen.
4. style.css muss nicht ersetzt werden, da sie unverändert ist.

Wichtig:
Web Worker funktionieren je nach Browser nicht zuverlässig, wenn index.html direkt per Doppelklick als file:// geöffnet wird.
Dann die Anwendung über einen lokalen Webserver (z. B. localhost) oder über den Webserver bereitstellen, auf dem sie ohnehin läuft.
