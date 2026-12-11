// Throwaway maps for the tests of large maps (6 against 6, 12 in free for all) and of the secrets
// system. They are registered into the map tables of this test process only (registerMap).
//  biglab:    110 x 88 m open field with cover, flagged large, 12 spawns per team.
//  secretlab: the same size with a wall across the middle (z = 0) that only the passage 'door' opens:
//             all switches sit on the north face of the wall (shoot them from +z):
//    lever (x 10) opens the passage 'door' (slides sideways, 12 s)
//    chain (x -10) trap 'drop': everybody in x -6..6, z 8..14 is out after 0.8 s (35 s cooldown)
//    floor (x 18)  trap 'trapdoor': pit under x -14..-10, z 8..12 for 10 s
//    barrel (x -18) trap 'barrelTrap': paint burst at (10, 0.3, 10)
//    spore (x 24)  trap 'spores': smoke cloud at (-20, 0.3, 10)
import * as THREE from 'three';
import { Occluders } from '../../src/world/Occluders.js';
import { Secrets } from '../../src/world/Secrets.js';
import { registerMap } from '../../src/world/Arena.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FIELD = { halfX: 55, halfZ: 44, wallH: 3 };   // 110 x 88 m, like the large maps

function base() {
  const occ = new Occluders();
  occ.bounds = { minX: -55, maxX: 55, minZ: -44, maxZ: 44 };
  const spawns = [];
  for (let i = 0; i < 12; i++) {
    const x = -22 + i * 4;
    spawns.push({ team: 0, pos: V(x, 0, 38), yaw: 0 }, { team: 1, pos: V(-x, 0, -38), yaw: Math.PI });
  }
  spawns.forEach((s, i) => { s.index = i; });
  return { occ, spawns };
}

function createBigLab() {
  const { occ, spawns } = base();
  for (const x of [-20, -10, 0, 10, 20]) {
    occ.addCentered(x, 0, 3, 1.4, 1.2, 'medium');
    occ.addCentered(x + 5, 7, 2, 2.4, 1, 'tall');
    occ.addCentered(x + 5, -7, 2, 2.4, 1, 'tall');
    occ.addCentered(x, 12, 1.6, 1.0, 1.6, 'low');
    occ.addCentered(x, -12, 1.6, 1.0, 1.6, 'low');
  }
  return { occluders: occ, shapes: [], spawns, field: FIELD };
}

function createSecretLab() {
  const { occ, spawns } = base();
  occ.add(V(-55, 0, -0.2), V(-2, 3, 0.2), 'tall');
  occ.add(V(2, 0, -0.2), V(55, 3, 0.2), 'tall');
  const secrets = new Secrets(occ);
  const sw = (id, x, triggers) => secrets.addSwitch({ id, box: [[x - 0.2, 1.2, 0.2], [x + 0.2, 1.6, 0.35]], look: 'lever', triggers });
  sw('lever', 10, 'door'); sw('chain', -10, 'drop'); sw('floor', 18, 'trapdoor'); sw('barrel', -18, 'barrelTrap'); sw('spore', 24, 'spores');
  secrets.addPassage({ id: 'door', door: [[-2, 0, -0.2], [2, 3, 0.2]], motion: 'slide' });
  secrets.addTrap({ id: 'drop', area: [[-6, 0, 8], [6, 3, 14]], kind: 'fall' });
  secrets.addTrap({ id: 'trapdoor', area: [[-14, -1.4, 8], [-10, 1.5, 12]], kind: 'pit' });
  secrets.addTrap({ id: 'barrelTrap', area: [[8, 0, 8], [12, 2, 12]], kind: 'burst', pos: [10, 0.3, 10] });
  secrets.addTrap({ id: 'spores', area: [[-22, 0, 8], [-18, 2, 12]], kind: 'cloud', pos: [-20, 0.3, 10] });
  return { occluders: occ, shapes: [], spawns, field: FIELD, secrets };
}

registerMap({ id: 'biglab', name: 'BIG LAB', tag: 'test arena', large: true }, createBigLab);
registerMap({ id: 'secretlab', name: 'SECRET LAB', tag: 'test arena', large: true }, createSecretLab);
