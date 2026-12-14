// Paintball marker classes. All numbers are gameplay tuning, roughly based on real markers
// (paintballs leave the barrel at ~85–115 m/s and drop noticeably beyond 25 m).
export const GUNS = {
  spring: {
    id: 'spring', name: 'Spring Sniper', slot: 0,
    interval: 1.35,       // s between shots (bolt cycle)
    muzzleVel: 118,       // m/s
    spread: 0.2,          // deg, base cone half-angle (paintballs are never laser-accurate)
    moveSpread: 2.6,      // deg added at full run speed
    bloom: 0, bloomMax: 0,
    magSize: 5, reserveMags: 6, reloadTime: 2.6,
    sight: 'acog', adsZoom: 4.0, adsTime: 0.28,
    recoil: 0.045, sound: 46, preferredRange: [25, 70],
    damage: 80,           // HP per ball in the 100 HP mode (head: x HEAD_MUL)
    color: 0x3b3f46,
  },
  pump: {
    id: 'pump', name: 'Pump', slot: 1,
    interval: 0.8, muzzleVel: 92, spread: 0.6, moveSpread: 1.8,
    pellets: 8,           // balls per shell, like a pellet shotgun
    pelletSpread: 3.0,    // deg, cone of the pellet pattern around the aim point
    bloom: 0, bloomMax: 0,
    magSize: 8, reserveMags: 6, reloadTime: 2.1,
    sight: 'iron', adsZoom: 1.1, adsTime: 0.18,
    recoil: 0.05, sound: 40, preferredRange: [3, 20],
    damage: 18,           // per pellet
    color: 0x5a3d2b,
  },
  auto: {
    id: 'auto', name: 'Auto', slot: 2,
    interval: 1 / 13, muzzleVel: 88, spread: 1.35, moveSpread: 2.2,
    bloom: 0.22, bloomMax: 2.4, // deg per shot, decays 6 deg/s
    magSize: 45, reserveMags: 5, reloadTime: 2.9,
    sight: 'holo', adsZoom: 1.15, adsTime: 0.2,
    recoil: 0.012, sound: 34, preferredRange: [0, 22],
    damage: 20,
    color: 0x22262b,
  },
};

// Energy blade (DOCKING BAY 7, replaces the pump there): melee. A swing hits the nearest enemy in
// front within `range` / `arc`. Holding the right mouse button is the block stance: shots and swings
// from the front are blocked with BLOCK_CHANCE (shots fly off again, owned by the blocker).
GUNS.blade = {
  id: 'blade', name: 'Energy Blade', slot: 1, melee: true,
  interval: 0.6, range: 2.6, arc: 62,
  muzzleVel: 0, spread: 0, moveSpread: 0, bloom: 0, bloomMax: 0,
  magSize: 1, reserveMags: 0, reloadTime: 0.1,
  sight: 'none', adsZoom: 1, adsTime: 0.12,
  recoil: 0, sound: 22, preferredRange: [0, 3.5],
  damage: 55,
  color: 0x2a2a2e,
};
// Pulse pistol (STARSHIP): one small pistol with three firing modes on the three slots.
GUNS.pulsePrecise = { ...GUNS.spring, id: 'pulsePrecise', name: 'Pulse \u00b7 Precise', sight: 'holo', adsZoom: 2.4, magSize: 6, interval: 1.0 };
GUNS.pulseSpread = { ...GUNS.pump, id: 'pulseSpread', name: 'Pulse \u00b7 Spread', pellets: 6, pelletSpread: 4.2, muzzleVel: 80, magSize: 6, preferredRange: [2, 14], sight: 'holo' };
GUNS.pulseAuto = { ...GUNS.auto, id: 'pulseAuto', name: 'Pulse \u00b7 Auto', magSize: 36, sight: 'holo' };

export const GUN_ORDER = ['spring', 'pump', 'auto'];

export function cycleSlot(weaponId, steps, pending = -1) {
  const slot = pending >= 0 ? pending : GUN_ORDER.indexOf(weaponId);
  const n = GUN_ORDER.length;
  return ((slot + steps) % n + n) % n;
}
// Weapon kits of the maps: which gun sits in which slot (slot ids stay spring / pump / auto).
export const KITS = {
  blaster: { pump: 'blade' },
  pulse: { spring: 'pulsePrecise', pump: 'pulseSpread', auto: 'pulseAuto' },
};
export const BLOCK_CHANCE = 0.7;
// 100 HP mode: head hits count this much more, a paint grenade takes GRENADE_DAMAGE.
export const HEAD_MUL = 1.6;
export const GRENADE_DAMAGE = 70;
// One-handed weapons (the other hand can hold them, see Actor.leftHand): wands, the pulse
// pistol and the energy blade.
export function oneHanded(gun, style) { return style === 'wand' || style === 'pulse' || !!gun?.melee || String(gun?.id).startsWith('pulse'); }
export const GRAVITY = 9.81;
// Real paintballs sometimes bounce off without breaking (glancing hits on soft gear).
export const BOUNCE_CHANCE = 0.18;
export const ADS_SPREAD_MUL = 0.45;
export const CROUCH_SPREAD_MUL = 0.75;
