# Wie dieses Repository entstanden ist

Das Original lag in `C:\Users\Noah\paintball-claude` auf einem PC, den es nicht mehr gibt.
Claude hat das Spiel in der Claude-Code-Sitzung „Paintball-Spielprojekt suchen“ (4.–10.12.2026)
ab dem 5.12. von Grund auf geschrieben. Dieses Repository ist aus dem kompletten Verlauf dieser
Sitzung zurückgewonnen:

- Jede Datei, die mit `Write` angelegt oder mit `Edit` geändert wurde, wurde in der
  Originalreihenfolge nachgespielt.
- Die etwa 380 Shell-Befehle (`python`-/`sed`-Skripte, `cat >`, `cp`, `rm` …), die Dateien geändert haben,
  wurden in derselben Reihenfolge in einer abgeschotteten Kopie erneut ausgeführt. Dazu kommen die wenigen
  PowerShell-Änderungen.
- Jeder vollständige Dateistand, den die Sitzung später gelesen hat, diente als Kontrollpunkt.

Skripte: `replay.py` (Nachspielen) und `parse.py` (Verlauf lesen).

## Prüfung

`node --test "test/node/*.test.mjs"` → **110 von 110 Tests bestanden**. Das ist derselbe Stand wie
im Original am 10.12.

Browser-Tests (Playwright, in einem Cloud-Container ohne Grafikkarte): **17 bestanden, 1 übersprungen
(wie im Original), 10 fehlgeschlagen**. Alle 10 Fehler sind Zeitprobleme: Ohne GPU rendert Chromium dort
etwa 3 Bilder pro Sekunde, die Simulation läuft dadurch mit rund 41 % Geschwindigkeit. Die Tests warten
aber eine feste Zeit (z. B. ist die Figur nach der Wartezeit erst zu 80 statt über 90 % geduckt).
Im Original bestanden auf dem PC mit Grafikkarte 27 Tests, 1 wurde übersprungen. Das Spiel selbst
startet im Browser ohne Fehler.

## Neu erzeugte Binärdateien

Binärdateien standen nicht im Verlauf. Sie wurden mit denselben Werkzeugen neu erzeugt:

- `assets/models/*.glb`: mit Blender 5.3.1 (derselben Version wie im Original) aus `tools/blender/*.py`.
  Beim Raumschiff stimmen die Dreiecks- und Punktzahlen exakt mit dem letzten Original-Export überein.
- `assets/maps/<id>.jpg`: Vorschaubilder für den Startbildschirm, headless gerendert mit den
  Original-Kamerapositionen und derselben Bildauswahl wie im Original (640x360, JPEG-Qualität 80).

Nicht wiederhergestellt: der Ordner `screenshots/`. Das waren nur Bilder für den Chat, das Spiel braucht sie nicht.
