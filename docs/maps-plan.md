# Plan: vier große Karten für 8–12 Spieler

Stand: 11.12.2026. Umsetzung in zwei Phasen: zuerst die Technik (Phase 1), dann die vier Karten,
jede für sich (Phase 2). Alle Texte im Spiel und im Code auf Englisch wie bisher; dieser Plan ist
auf Deutsch.

## Grundregeln für alle vier Karten

- **Größe** (Feld = `occ.bounds`): Schweden 128 × 96 m, die anderen drei 110 × 88 m. Heute haben die
  meisten Karten 60 × 40 m, die größte (Smuggler's Cove) 80 × 64 m. Die neuen vier sind die
  größten im Spiel.
- **8–12 Spieler, viel Deckung:**
  - drei Hauptwege (links, Mitte, rechts) plus Flankenwege, Querverbindungen alle ~15–20 m
  - bei dieser Größe zusätzlich Zwischenziele auf halbem Weg (Gebäude, Hügel, Ruinen), damit
    die Wege zwischen den Spawns (~80–120 m) nicht leer wirken; Spawns ~90 m auseinander
  - keine freie Sichtlinie über mehr als ~30 m durch die Mitte ohne Deckung; Deckung (hüft- und
    kopfhoch gemischt) etwa alle 6–8 m, auf den Wegen und daneben
  - Höhenstufen (Hügel, Obergeschosse, Dächer, Brücken), aber keine Stelle, von der aus man ein
    Spawn-Gebiet einsehen kann
  - mindestens 6 Spawns pro Team, im Spawn-Gebiet verteilt, und 12 FFA-Punkte über die ganze Karte
- **Fair:** Karten werden wie bisher spiegelsymmetrisch gebaut (`Kit`, `K.s` spiegelt die
  Nordhälfte nach Süden). Kleine Unterschiede in Deko sind erlaubt, nicht in Deckung oder Wegen.
- **Bauweise:** komplett im Code (`MapKit`/`Kit`, Buckets, gebackenes Licht wie die anderen
  Karten). Blender ist auf diesem Rechner nicht vorhanden; keine neuen `.glb` nötig. Vorhandene
  Modelle (`props.glb` usw.) dürfen benutzt werden.
- **Eigene Gestaltung:** Schauplätze sind genre-typisch (Trouble-in-Terrorist-Town-artige
  Partykarten), aber eigene Grundrisse, eigene Namen, eigene Texturen. Keine Nachbauten bestimmter
  Karten oder Spiele, keine fremden Texturen, Logos oder Figuren.
- **Leistung:** Draw Calls und Bildzeit mit `npm run bench` gegen eine bestehende Karte
  vergleichen; Ziel: höchstens ~1,5× der heutigen größten Karte.
- **Tests:** `test/node/maps.test.mjs` prüft jede Karte in `MAPS` automatisch (Spawns frei und
  verbunden, nichts zu tief über dem Kopf, Bots bleiben nicht stecken). Dazu kommen eigene Tests
  pro Karte (siehe unten). `npm run test:node` muss grün sein.

## Phase 1: Technik

### 1a. 8–12 Spieler

Heute: Team ALPHA = 1–4 Menschen, Team BRAVO = 1–6 Bots, FFA = 4 Plätze
(`MAX_HUMANS`, `MAX_BOTS` in `world/Materials.js`, `FFA` in `core/Sim.js`).

- Neue Einstellung **„Spieler pro Team“ (1–6)**: ALPHA = Menschen + Bot-Mitspieler bis zur
  Teamgröße, BRAVO = Bots. 6 gegen 6 = 12 Spieler. Bisheriges Verhalten (1 Mensch gegen n Bots)
  bleibt als Standard möglich.
- `MAX_BOTS` auf 11, 11 Bot-Namen und gut unterscheidbare Bot-Farben.
- FFA: Plätze hängen von der Karte ab: große Karten (`MAPS[id].large`) 12, sonst wie bisher 4.
- Online: Raumgröße, Protokoll und Anti-Cheat-Budgets auf 12 Spieler prüfen und anpassen
  (Spieler-IDs, Snapshot-Größe, Befehlsbudget pro Spieler, Beitrittslimits).
- KI: Kosten für 11 Bots messen (`npm run bench`); falls nötig Bots, die weit weg sind, seltener
  denken lassen.
- Tests: 6 gegen 6 läuft ein ganzes Match ohne Fehler; FFA mit 12 auf einer großen Karte.

### 1b. Große Karten

- `MAPS`-Eintrag bekommt `large: true` (für FFA-Plätze, Menü-Hinweis „LARGE · 8–12 PLAYERS“).
- Bodenfarbe (`PaintLayer`): Auflösung je nach Kartengröße; auf Ultra bei großen Karten 4096.
- Sonnenschatten-Box, Nebel und Kamera-Fernebene je Karte passend zur Größe (kommt aus `env`).

### 1c. Geheimschalter, Geheimgänge, Fallen (`world/Secrets.js` + Sim)

Allgemeines System, das jede Karte benutzen kann; heute gibt es nur die Schiebetüren der
Starship-Karte (`Occluders.addDoor`, öffnen sich in der Nähe).

- **Schalter** (`secrets.addSwitch({ id, box, look })`): ein kleines, gut versteckt aussehendes
  Objekt (Buch, Kerzenhalter, Bild, Hebel, Kristall). **Ausgelöst durch einen Farbtreffer** auf
  seine Hitbox (funktioniert mit Maus, Touch und für Bots gleich, deterministisch in der Sim).
  Ein Schalter löst eine oder mehrere Aktionen aus.
- **Geheimgang** (`secrets.addPassage({ id, door: [min, max], motion, openFor })`): eine Wand,
  ein Regal, ein Kamin oder eine Felsplatte, die sich wegdreht/wegschiebt. Zu: blockiert Laufen,
  Schüsse und Sicht. Offen für `openFor` Sekunden (Standard 12 s), dann schließt sie wieder
  (schließt nicht, solange jemand drinsteht). Navigation der Bots läuft durch (wie die
  Schiebetüren), Bots kennen die Schalter und benutzen Gänge gelegentlich.
- **Falle** (`secrets.addTrap({ id, area, kind, warn, cooldown })`):
  - `fall`: etwas fällt herunter (Kronleuchter, Baumstämme, Felsbrocken): nach `warn` (0,8 s,
    Knarren, Staub, Wackeln) ist jeder in `area` raus. Gezählt als Eliminierung für den, der den
    Schalter getroffen hat („TRAP“ im Killfeed), eigene Teammitglieder ausgenommen.
  - `pit`: der Boden öffnet sich, wer drauf steht, fällt in eine Grube (nicht raus, aber gefangen,
    bis er rausklettert).
  - `burst`: Farbexplosion wie eine Granate (z. B. Fass, Geysir).
  - `cloud`: Sporen/Rauch, blendet wie die Rauchgranate.
  - Abklingzeit 30–45 s; im Spiel sieht man am Schalter, ob er bereit ist (leuchtet schwach).
- **Netz:** Zustand aller Schalter/Gänge/Fallen im Snapshot (Bitfeld + Zeit), Ereignisse
  `secretOpen`, `trapWarn`, `trapFire`. Der Host entscheidet; Anti-Cheat prüft wie bei
  Treffern.
- **Ansicht:** Bewegung der Gänge animiert, Geräusche, Lichtblitz (FlashLights) beim Auslösen.
- **Tests:** zu = blockiert, offen = begehbar; schließt nicht auf einem Spieler; Falle trifft nur
  in der Fläche; Abklingzeit; Wertung; Determinismus (gleicher Seed = gleiches Ergebnis).

## Phase 2: die vier Karten

### MIDSOMMARSJÖN (`sweden`, 128 × 96 m, Tag, tiefe Sommersonne)

Schwedische Seenlandschaft wie auf dem Foto: dunkelblauer See zwischen Nadelwald, rote Häuschen.

- **Mitte:** ein langer See als Kanal quer durch die Karte (Ost–West), drei Übergänge: Holzbrücke
  (Mitte), flache Furt zum Waten (links), Bootssteg mit Ruderbooten (rechts). Wasser bremst und
  Farbe spritzt weg (wie `coveWater` auf Cove).
- **Seiten:** eine Seite dichter Fichten-/Kiefernwald (Nahkampf), andere Seite Kahlschlag mit
  Stümpfen, Reisighaufen, einzelnen Birken (offener, aber mit Deckung durch Findlinge und
  Holzstapel).
- **Spawns:** je ein Hof mit **roten Häuschen** (Falunrot, weiße Ecken/Fenster, Ziegeldach),
  Scheune (zwei Ebenen, begehbar), Holzstapel, Briefkasten, Zaun.
- **Weitere Orte:** Wiese mit Mittsommerstange, Sauna auf einem Steg, Bootshaus, Stromleitung über
  den See, Feldweg mit Gatter.
- **Deckung:** Holzstapel, Heuballen, Findlinge, umgestürzte Bäume mit Wurzelteller, Zäune,
  Boote, Bootshaus.
- **Geheimnis:** Erdkeller (jordkällare) an jedem Hof mit Tunnel unter dem Feldweg (Schalter:
  eine Laterne); Falle: Holzstapel am Hang rollt den Weg hinunter (`fall`).
- **Easter Eggs:** Elch am Waldrand, Dalapferd auf einer Veranda, Krebsfest-Lampions, Angler im
  Boot.
- **Test:** Wasser bremst; alle drei Übergänge verbinden beide Ufer.

### WOLFSDORF (`voxel`, 110 × 88 Blöcke à 1 m, Abenddämmerung mit großem Mond)

Dorf, in dem nachts Werwölfe umgehen, in klassischer Voxel-Optik.

- **Blöcke:** gleichmäßige 1-m-Würfel. Texturen 16 × 16 Pixel, selbst gemalt (Canvas, feste
  Seeds), `NearestFilter`, keine Mipmap-Unschärfe (oder Mipmaps nur bis 16 px). Ein Textur-Atlas.
- **Grasblock (wichtig):** Seiten braune Erde mit grüner Graskappe oben; die Grenze ist eine
  **gezackte, pixelige Kante** (pro Pixelspalte 2–5 px tief, zufällig, aber nahtlos von Block zu
  Block). Oberseite grün mit Pixelrauschen. Unterseite Erde.
- **Weitere Blöcke:** Erde, Stein, Kies, Holzbretter, Baumstamm (Rinde/Jahresringe), Laub (mit
  Lücken, alphaTest), Glas, Fackel (leuchtet), Wolle in Teamfarben, Ziegel, Heu.
- **Aufbau:** Dorfplatz mit Brunnen und Versammlungskreis in der Mitte, Kirchturm, Windmühle,
  Fachwerkhäuser zum Durchlaufen, Felder mit Zäunen, Waldrand, Bach. Hügel in Blockstufen
  (1-Block-Stufen sind mit dem Kantenklettern ersteigbar, höhere Wände nicht).
- **Technik:** Karte als Blockraster im Code. Nebeneinanderliegende Blöcke zu großen Hitboxen
  zusammenfassen (greedy), Render-Geometrie nur sichtbare Flächen, zusammengefasst pro Material
  → wenige Draw Calls.
- **Geheimnis:** Hebel im Kirchturm öffnet einen Gang unter dem Dorfplatz; Falle: Bretterboden in
  der Scheune öffnet sich (`pit`), Pulverfass am Brunnen (`burst`).
- **Easter Eggs:** ein Wolf, der auf dem Hügel den Mond anheult; Vogelscheuche; Kürbisfeld.
- **Test:** keine Grasblock-Seite ohne Kante; alle Stufen erreichbar; Hitboxen decken genau die
  Blöcke ab.

### BLACKWOOD MANOR (`manor`, 110 × 88 m, Nacht, Gewitter, dunkel)

Herrenhaus mit Garten, typisch für Party-Partien mit Verrätern.

- **Haus (Mitte):** Eingangshalle mit großer Treppe, Bibliothek, Speisesaal, Küche,
  Wintergarten, Galerie im Obergeschoss, Weinkeller.
- **Außen:** Garten mit Heckenlabyrinth, Springbrunnen, Pavillon, Friedhof, Gewächshaus, Remise.
  Spawns: ALPHA am Tor (Nord), BRAVO am Gartenpavillon/Remise (Süd), gespiegelt.
- **Geheimgänge:** Kamin in der Bibliothek (Schalter: Kerzenhalter), Bücherregal (Schalter: ein
  Buch), Bild in der Galerie; Gang vom Weinkeller in den Garten.
- **Fallen:** Kronleuchter in der Eingangshalle (`fall`), Weinfässer im Keller (`burst`).
- **Licht:** Blitze erhellen alles kurz (FlashLights + Himmel), Kerzen, Kamine; dunkle Karte
  (Lampen, Westenlicht zählen).
- **Easter Eggs:** Ritterrüstung, deren Kopf sich mitdreht; Klavier, das allein spielt.

### VERDANT RIFT (`alien`, 110 × 88 m, Dämmerung auf einem fremden Planeten, dunkel)

Fremder Dschungelplanet, keine Raumschiff-Innenräume (davon gibt es schon zwei).

- **Gelände:** Schlucht mit leuchtendem Bach in der Mitte, Riesenpilze und Farne als Deckung,
  Kristallfelder, Felsbögen, Höhlen, zwei Monde und ein Ringplanet am Himmel, leuchtende Pflanzen
  (Biolumineszenz).
- **Spawns:** je eine gelandete Forschungskapsel mit Zelt-Modulen und Kisten.
- **Mitte:** Ruine einer fremden Zivilisation (Monolithen, Treppenpyramide flach, mit Durchgängen).
- **Geheimnis:** Kristall treffen → Felswand gleitet zur Seite, Höhlentunnel unter der Schlucht.
- **Fallen:** Geysir-Schlote (`burst`), Sporenpilze (`cloud`).
- **Easter Eggs:** großes Wesen, das in der Ferne vorbeizieht; kleine Hüpfwesen.

## Reihenfolge

1. Phase 1 (Technik) zuerst, in diesem Zweig. Tests grün.
2. Phase 2: die vier Karten unabhängig voneinander (je eigener Zweig/Worktree), jede trägt sich
   in `MAPS`/`CREATE`/`VIEW` in `world/Arena.js` ein. Danach zusammenführen.
3. Zum Schluss: alle Tests, Bench, Ansicht im Browser, ein Commit pro Karte.
