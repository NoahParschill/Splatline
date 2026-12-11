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
    color: 0x3b3f46,
  },
  pump: {
    id: 'pump', name: 'Pump', slot: 1,
    interval: 0.48, muzzleVel: 98, spread: 0.55, moveSpread: 1.8,
    bloom: 0, bloomMax: 0,
    magSize: 12, reserveMags: 6, reloadTime: 2.1,
    sight: 'iron', adsZoom: 1.1, adsTime: 0.18,
    recoil: 0.03, sound: 38, preferredRange: [10, 32],
    color: 0x5a3d2b,
  },
  auto: {
    id: 'auto', name: 'Auto', slot: 2,
    interval: 1 / 13, muzzleVel: 88, spread: 1.35, moveSpread: 2.2,
    bloom: 0.22, bloomMax: 2.4, // deg per shot, decays 6 deg/s
    magSize: 45, reserveMags: 5, reloadTime: 2.9,
    sight: 'holo', adsZoom: 1.15, adsTime: 0.2,
    recoil: 0.012, sound: 34, preferredRange: [0, 22],
    color: 0x22262b,
  },
};

export const GUN_ORDER = ['spring', 'pump', 'auto'];
export const GRAVITY = 9.81;
// Real paintballs sometimes bounce off without breaking (glancing hits on soft gear).
export const BOUNCE_CHANCE = 0.18;
export const ADS_SPREAD_MUL = 0.45;
export const CROUCH_SPREAD_MUL = 0.75;
