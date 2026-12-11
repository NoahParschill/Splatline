# Paintball (Three.js)

Speedball paintball in the browser: you against a non-cheating AI opponent.

```
npm install
npm start          # http://127.0.0.1:8767
npm run start:lan  # same, reachable from a phone on the same Wi-Fi (address is printed)
npm test           # Node tests + Playwright (desktop, mobile touch, 144 Hz perf report)
npm run bench      # bot-vs-bot balance and simulation cost
```

## Controls
Desktop: WASD move · mouse look · LMB fire · RMB aim down sights · R reload · 1/2/3 or Q / wheel switch marker ·
C crouch · Space jump · Esc options · F3 AI debug.

Phone (auto-detected): left thumb = floating joystick · right half = drag to look · **FIRE button doubles as look
stick** (hold to fire, drag the same finger to aim) · AIM toggle · R · jump · crouch · weapon switch. Options: touch
sensitivity, button size, optional auto-fire.

## Markers and sights
| Class | Behaviour | Sight |
| --- | --- | --- |
| Spring sniper | 118 m/s, 1.35 s bolt cycle, 5 rounds, very precise | 4x ACOG-style prism (picture-in-picture render target), chevron + bullet-drop marks |
| Pump | 98 m/s, 0.48 s, 12 rounds, precise | Iron sights: rear notch + front post (Kimme und Korn) |
| Auto | 88 m/s, 13 rounds/s, 45 rounds, spread blooms | Holographic red dot (ring + dot) |

Paintballs drop (gravity), one break = out, ~18 % of body hits bounce without breaking (as in real paintball).

## AI
Perception only through line-of-sight raycasts inside a field of view, shot sounds (noisy position) and incoming
paint. Every bot shot is audited against geometry (`sim.audit`). Behaviour tree top level (dead / emergency reload /
utility), utility layer scores engage, take cover, retreat, hold angle (with peeking), flank, reposition to the
last known position, reload and search. A* on a 0.5 m nav grid with danger costs for cells the enemy can see.
Weapon class is chosen by distance, empty magazine → switch instead of reload when it is faster.

## Testability
- Fixed 60 Hz simulation (`src/core/Sim.js`) with seeded RNG, renderer-free, identical in Node and the browser.
- `window.__game = { sim, arena, ai, players, perf, api }`.
- `?headless=1&seed=1234&ticks=N` runs N ticks bot-vs-bot without rendering → `window.__testReport`.
- `test-results/perf-report.json` holds the measured 144 Hz budget analysis after `npm test`.

## Layout
See `SPEC.md`. Extra files beyond the spec layout: `src/core/Sim.js` (simulation), `src/ai/AIController.js`,
`src/actor/CharacterView.js`, `src/weapon/{GunModels,Sights,ViewModel}.js`.
