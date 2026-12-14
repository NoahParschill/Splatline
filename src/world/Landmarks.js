import { SetPiece } from './SetPiece.js';
import * as industrial from './IndustrialArt.js';

import * as outdoor from './OutdoorArt.js';
import * as festival from './FestivalArt.js';
const builders = { ...industrial, ...outdoor, ...festival };

export function dressArena(group, arena) {
  const build = builders[arena.map];
  if (!build) return;
  const batch = new SetPiece();
  build(batch, arena);
  batch.addTo(group);
}
