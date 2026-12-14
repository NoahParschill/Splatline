# Blender-Objektliste für alle 16 Maps

Die Reihenfolge richtet sich nach Sichtbarkeit auf Laufwegen, Häufigkeit und dem Unterschied, den eine bessere Silhouette aus Spielerhöhe macht. P1 umfasst häufige Deckung und Lichtquellen, P2 markante Einzelstücke und P3 kleine Details abseits der Hauptwege.

| Rang | Map | Objekt und Befund | Umsetzung in Blender |
|---|---|---|---|
| P1 | Verdant Rift | Versorgungskisten am Lager, bisher ein Quader mit Lichtpunkt | Abgesetzter Deckel, Schutzleisten und eingelassene Statusanzeige |
| P1 | Docking Bay 7 | Einzelne Frachtkisten mit flachen Bändern | Abgeschrägte Profile, Eckbeschläge und Verschlüsse, vorhandene Etiketten erhalten |
| P1 | Container Yard | Identische Holzkisten in jedem Stapel | Neue diagonale Verstrebungen, Bretterfugen und Metallbeschläge für die oberen Kisten |
| P1 | Storm Drain | Dieselben Kisten in den engen Gängen | Verstärkte Kisten mit der vorhandenen Tunnelbeleuchtung |
| P1 | Hollow Pines | Felsdeckung mit gleichförmig runder Grundform | Drei gebrochene Felsprofile mit Mooskanten |
| P1 | Maple Shrine | Runde Gartensteine an Teich und Wegen | Drei nach oben schmalere Steinformen mit verwitterten Flanken |
| P1 | Midsommarsjön (Sweden) | Zylindrische Stümpfe im Kahlschlag | Drei Wurzelansätze mit unterschiedlichen Rindenprofilen und Jahresringen |
| P1 | Frostpass | Geschlossene Laternen verdecken das Glas | Offene Metallstreben, profilierte Haube, sichtbarer Leuchtkörper |
| P1 | Night Market | Wiederholte glatte Lampionkugeln | Gerippter Papierkörper und Zierabschluss bei erhaltener Lichtfarbe |
| P2 | Skyhoop Stadium | Flache Rücken der übergroßen Bücher | Runde Bindung, Goldbünde und gestaffelte Seiten mit den vorhandenen Runen |
| P2 | Smuggler’s Cove | Schatztruhe mit abgeschnittenen Metallbändern | Gewölbter Deckel, durchgehende Bügel, Schloss und Nieten |
| P2 | Midnight Museum | Vitrinen auf flachen Sockeln | Zurückgesetzter Fuß, gestufter Messingrahmen und profilierte Kanten |
| P2 | Starship Halcyon | Zweiteilige Sitzquader | Drei Polstersegmente mit Paspeln und zurückgesetztem Unterbau |
| P2 | Blackwood Manor | Identische Grabsteine mit Kugelabschluss | Drei behauene Silhouetten mit Relief und Sockel |
| P3 | Playroom | Rechteckige Farbplättchen | Runde Farbnäpfe mit eingetiefter Farbfläche und Rand |
| P3 | Wolfsdorf | Einfacher Stab am Glockenturm | Blockiger Wandschalter mit Lager, Griff und Montageplatte |

## Technische Vorgaben

Die Modelle verwenden die vorhandenen Materialien und Farben der Maps. Positionen, Kollisionsflächen, Schalter und Laufwege bleiben erhalten. Die Bibliothek wird mit `blender -b --python tools/blender/details.py` als `assets/models/details.glb` erzeugt. Ohne geladene Bibliothek bleiben die bisherigen Modelle verfügbar.
