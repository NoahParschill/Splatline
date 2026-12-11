# Asset licenses

The game currently ships **zero downloaded binary assets**. Everything visible is generated at runtime:

| Asset | Source | License |
| --- | --- | --- |
| Humanoid characters, skeleton (19 bones), all 9 animation clips | Procedural (`src/actor/SkeletonBuilder.js`) | Original code, this project |
| Paintball markers incl. ACOG / iron / holographic sights | Procedural (`src/weapon/GunModels.js`) | Original code, this project |
| Arena bunkers, nets, posts | Procedural (`src/world/Arena.js`) | Original code, this project |
| Turf, net, paint splat, reticle textures | Canvas-generated (`src/world/Materials.js`, `src/weapon/Sights.js`) | Original code, this project |
| three.js | npm `three@0.187.0` | MIT |

## Adding free assets later

Only CC0 / permissive sources are allowed: Quaternius (CC0), Kenney (CC0), Poly Pizza (check per model: CC0 or CC-BY),
OpenGameArt (check per asset). For every file added to `assets/`, add a row here with: file, author, source URL,
license, date downloaded, and register it in `assets/manifest.json`. The procedural fallback must keep working when
the files are missing.
