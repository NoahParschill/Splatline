# 3D Paintball — Project Spec (single source of truth)

## Product
Browser-based (Three.js, WebGL2) competitive paintball shooter: human player vs. AI opponent
in an arena. Runs locally on Windows with `npm start` at http://127.0.0.1:8767.
Ports 8765 and 8766 are used by the local Flash Next status and OpenCode analytics pages.

## Hard requirements
1. **Performance**: target stable 144 FPS (6.94 ms frame budget). HUD shows FPS + frametime
   graph + draw calls + triangles. Graphics options menu (quality presets, shadows on/off,
   resolution scale) that lets the user actually reach their display refresh rate.
2. **AI opponent**: no cheating. Only world-space perception (line-of-sight raycast against
   occluders, sound events, last-known-position memory). Architecture: Utility AI scoring +
   Behavior Tree top level. Must flank, use cover, hold angles, retreat under pressure,
   switch weapon class tactically, reposition to last-known-enemy-position when it loses sight.
3. **No custom 3D modeling.** Free assets only (Quaternius / Kenney / Poly Pizza / OpenGameArt),
   license-verified in `assets/LICENSES.md`. Procedural fallback must exist so the game runs
   with zero downloaded binaries.
4. **Full skeletal animation** for humanoid characters: idle, run, strafe, aim (upper-body
   1D blend + shoulder-pivot yaw), shoot recoil, reload, hit reaction, death.
5. **Gameplay**: multiple paintball gun classes with distinct behaviour — spring/sniper (slow,
   high power, low cap), pump (medium, precise), automatic (high rate, lower accuracy). Paint
   splatter marks on surfaces + character, ammo count per magazine, reload cadence, hit registration
   and points system, auto-respawn / new round on elimination.
   **Realistic weapon sights** with aim-down-sights (ADS: weapon moves to the eye line,
   FOV narrows, smooth transition, sight is part of the 3D weapon model, not a 2D overlay only):
   - Pump / shotgun class: iron sights — rear notch + front post (Kimme und Korn), aligned
     on the sight axis, slight ADS zoom (~1.1x).
   - Spring / sniper class: 4x ACOG-style prism scope — 4x magnification, chevron/BDC reticle,
     tube housing with dark scope ring and limited eye-box (vignette), reduced FOV outside
     the scope. Rendered via render-to-texture or FOV change; must hold the frame budget.
   - Automatic class: holographic red dot (Halo/EOTech style) — rectangular window, red
     circle + center dot reticle, ~1x, parallax-free (reticle stays on the aim point).
   - Reticles are emissive and readable in bright and dark areas; hip-fire keeps a simple
     crosshair. Sights work with mouse (right button) and touch (aim button).
   - Tests: ADS state per class, correct FOV/magnification, reticle centered on the
     ballistics aim point.
6. **Autonomous runtime testing** (Playwright + headless Chrome): controls, AI logic, animations,
   determinism, performance. A build that compiles is NOT a passed test.
7. **Mobile touch controls** (smartphones, portrait and landscape; primary target landscape):
   - Auto-detect touch devices (`pointer: coarse` / touch events) and show the touch UI;
     desktop keeps mouse + keyboard. Both map to the same input actions in `Input.js`.
   - Left thumb: floating virtual joystick (appears where the thumb lands, left half of the
     screen) for analog movement. Right half: drag-to-look camera with adjustable
     sensitivity, no pointer lock required.
   - Buttons sized at least 48x48 CSS px, reachable by the right thumb: fire (hold for
     automatic), aim, reload, jump/crouch, weapon switch. Optional auto-fire when the
     crosshair is on the opponent (toggle in options).
   - **Fire button doubles as look stick**: while the fire button is held, dragging that same
     finger rotates the camera (same sensitivity as drag-to-look), so the player can shoot
     and aim with one thumb without lifting it. Firing continues for the whole drag; the
     button stays anchored at its rest position and the finger may leave its bounds.
   - Multi-touch: moving, looking and firing at the same time must work.
   - Prevent page scrolling, pinch-zoom, double-tap zoom and text selection during play
     (`touch-action: none`, viewport meta). Fullscreen + landscape lock where supported.
   - Responsive HUD that respects safe-area insets (notches). Touch layout and sensitivity
     configurable in the options menu.
   - Mobile performance: a "Mobile" quality preset (lower resolution scale, simplified
     shadows) with the goal of a stable 60 FPS on a mid-range phone.
   - `npm run start:lan` serves the game on the local network (0.0.0.0) so a phone on the
     same Wi-Fi can open it; `npm start` stays bound to 127.0.0.1.
   - Mobile: request fullscreen + landscape lock from the first tap; in portrait show a
     "rotate your phone" prompt. Extra touch buttons for sprint (or full-push joystick =
     auto-sprint), slide, grenade and climb, wrapped around the FIRE/AIM pair.
8. **Presentation, feel and match flow** (all procedural, no downloads; keep the 144 Hz budget):
   - **Art direction**: a coherent themed arena instead of flat coloured boxes — e.g. an
     industrial yard at dusk: gradient sky dome, fog, warm key light + cool fill + hemisphere
     light, a few lamp posts, ACES tone mapping. Canvas-generated textures with detail:
     corrugated container ribs, hazard stripes, stencilled bay numbers/signage, floor lane
     markings, grime/wear. Bunkers read clearly as cover. Merge static geometry (few draw calls).
   - **HUD**: designed panels (player card with kills/deaths/score, scoreboard list, round
     timer + team score bar, weapon card with magazine/reserve, grenade count, slot list,
     kill feed, centred status banners like "ROUND 2", "ELIMINATED", "SPAWN SHIELD").
   - **Audio** (WebAudio, synthesized, no files): distinct shot sound per marker class,
     paint impact, ball bounce, reload, empty click, footsteps, hit marker, elimination and
     round cues. Positional (panner) for bot sounds. Volume slider + mute in options.
   - **Dynamic music** (core/DynamicMusic.js and core/Music.js) turns enemies close by /
     in view / aiming, paint flying past, hits taken, grenade bursts, own fire, low health,
     last one standing, the final duel and the round clock into an intensity (calm, tension,
     combat, peak) that rises within a second and settles over many. Layers (pad, arpeggio,
     bass, drums, motif, stabs), tempo and filters follow it. A tremolo cluster
     swells under fire. A heartbeat signals low health or a downed player. Stingers mark first
     contact, kills, hits, downs and revives. Music softens while downed, out,
     blinded or paused. Each map and the main menu have a dedicated arrangement. A single slider controls music volume.
     The director settles the score within a second or two after a round and once you are out,
     pulls it away for a moment when a hit lands, lifts the key from the next bar on a kill
     streak (2 / 3 / 4+ kills), dulls it at low health, pans the danger layer to the side the
     fire comes from and ticks the clock through the last ten seconds of a round.
     A round or match end plays no fixed sound: for two seconds the music that is running gets a
     boost, up after a win (major, more energy, open filter, a swell, heard in full even when you
     are out) or down after a loss (phrygian, the tempo drags, the pitch sinks about a semitone like
     a slowing tape, the filter closes, it gets quieter). A draw only settles it.
     Score and director share one master section (core/MusicMaster.js): rumble cut, less
     low-mid boom, presence and air, soft saturation, a gentle bus compressor and a stereo room
     whose size each map picks (long in the manor, close on the folk maps, drier in a firefight;
     short on phones). The drums are a small kit rendered into buffers once (punchy kick, snare
     with wires, metallic closed and open hats) and bypass the melodic lowpass.
   - **Paint visibility**: each character owns a distinct paint colour (player + every bot);
     balls, tracers, splats and grenade bursts use it. Visible tracers/ball trails (instanced,
     never filling the camera at point-blank). Surface splats persist for the whole match
     (pooled instanced decals, capped per quality preset). Paint also sticks to characters
     (attached to the animated rig, cleared on respawn).
   - **Movement**: sprint (Shift / joystick full push), crouch, slide from sprint (momentum
     decay, lowered eye), jump with coyote time + input buffering, landing impulse.
     **Climbable cover**: low bunkers/crates can be vaulted/mantled (jump or E near a ledge,
     prompt shown); perimeter walls not. Bots mantle too (pose on the skeleton).
   - **First-person POV motion**: weapon bob/sway, sprint lowering, slide roll, jump/land
     inertia, landing camera kick, reload dip, weapon-switch drop.
   - **Paint grenade**: throwable (G / touch NADE), 2 per life, gravity + bounces, short fuse,
     area paint burst that eliminates inside its core radius and leaves persistent paint.
     Bots hear it.
   - **Match flow**: **5 s spawn protection** after every spawn (visible shield), seeded
     random safe respawn points (several per team, filtered by collision and enemy sight
     lines, never the same one twice in a row), respawn keeps the weapon slot used at death,
     kill feed, round banner. Opponent count configurable (1–3 bots).
   - **Persistence**: options (quality, shadows, resolution, sensitivity, volume, difficulty,
     touch layout) are stored in `localStorage` and restored on load.
   - Paintball rules stay realistic: one broken ball = eliminated (no health bar), a share
     of hits bounce without breaking.

## Environment
Windows 10/11 x64, AMD Ryzen 7 2700X (8 cores), Radeon RX 5700, 32 GB RAM, 1920x1080.
Node v24.15.0, npm 11.12.1.

## OpenCode development workflow

During active development, always keep **at least three OpenCode subagents** assigned to
current work, in addition to the main session. Launch all three before starting a new
development wave. When one finishes, assign the next independent task in its area while
work remains. A subagent whose model request is queued still holds its assignment. Check
OpenCode's job list to confirm that the child sessions were actually created and to
distinguish running, queued, and completed work.

Use a separate child session for each area:

| Area | Owns |
| --- | --- |
| Simulation and opponent AI | Fixed-tick simulation, seeded randomness, paintball mechanics, perception and AI behavior. |
| Rendering, animation and UI | Three.js arena, asset integration, animation, HUD and frame-budget instrumentation. |
| Testing and verification | Node and Playwright tests, determinism checks, browser performance measurements and reproducible defect reports. |

The main session owns shared interfaces, integration, and the final test run. Give each
child an explicit task, allowed files, and a concrete acceptance check. Coordinate changes
to shared files through the main session so that children do not overwrite each other's
work. Child reports should contain changed paths, checks run, measured results, and any
blocker. Keep full tool logs and file contents in the owning session or a referenced file.

Each child session has its own context. Delegation spreads work across separate windows
and leaves the main session more room for integration. The current Strata profile has one
inference slot and a **32,768-token context per request**. OpenCode budgets **28,672 input
tokens and 4,096 output tokens**. Model requests queue and run one at a time, so start
independent child jobs together but expect them to receive tokens in sequence.

Read only the relevant sections and files for each task. Write code in small, complete
edits and keep shell output short. If a tool call is cut off at the output limit, retry
with a smaller patch. If compaction repeats without progress, record a brief handoff
with the relevant files and remaining check, then continue that task in a fresh child
session. Judge progress by verified changes and test results.

## Layout
```
paintball/
  SPEC.md              this file
  package.json         three, playwright (dev), serve-static dev server
  src/                 ES modules, plain JS (no TS build step)
    core/      Loop.js Clock.js Input.js Events.js TouchControls.js Audio.js
    perf/      Perf.js FrameBudget.js Quality.js
    world/     Arena.js Materials.js PaintMarks.js Occluders.js Tracers.js GrenadeView.js
    actor/     Actor.js SkeletonBuilder.js AnimationController.js States.js
    weapon/    Guns.js Ballistics.js Ammo.js PaintSplat.js
    ai/        Blackboard.js Perception.js UtilityAI.js BehaviorTree.js Skills.js Squad.js
    ui/        HUD.js Options.js Points.js
    net/       (none - local only)
    main.js    Game.js
  assets/      LICENSES.md, downloaded gltf/png (optional), manifest.json
  test/        node + playwright specs, bench harness
  README.md
```

## Determinism / testability contract
- Every simulation system takes an explicit `dt` and a seeded PRNG (`Rng.js`). No
  `Math.random()` in gameplay code.
- `window.__game` exposes `{ sim, arena, ai, players, perf, api }` for tests.
- Headless mode: `?headless=1&seed=1234&ticks=N` runs N fixed ticks and reports metrics to
  `window.__testReport`.

## Definition of done
`npm test` passes a suite that asserts: input mapping works (including touch: Playwright with
mobile emulation, e.g. a Pixel/iPhone device profile, drives joystick, look-drag and fire
simultaneously), ball hits register on target
volumes, AI never fires through walls (perception audit), AI reaches cover and flanks, all
named animations exist with non-zero bone motion, 144 Hz budget analysis is reported honestly
with the measured numbers of this machine. Also: distinct paint colours per character,
tracers are generated, splats persist, grenade throws/bursts/eliminates, sprint/slide/jump/
mantle work, 5 s spawn protection and safe random respawn work, options survive a reload,
audio cues fire (event-level test, no sound check needed).
