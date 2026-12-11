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

## Was (noch) fehlt

Binärdateien standen nicht im Verlauf:

- `assets/models/*.glb`: die Blender-Modelle (Waffen, Hangar-Schiffe, Props, Cove, Starship).
  Die Blender-Skripte dazu sind vollständig da (`tools/blender/*.py`). Ohne GLBs zeichnet das Spiel
  laut Projektnotizen automatisch den alten prozeduralen Look, es läuft also trotzdem.
- `assets/maps/<id>.jpg`: Vorschaubilder der Maps auf dem Startbildschirm.
- `screenshots/`: nur Bilder für den Chat, für das Spiel unwichtig.
