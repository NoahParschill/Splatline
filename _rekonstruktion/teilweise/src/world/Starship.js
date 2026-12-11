/* >>> LUECKE: Zeilen 1-139 fehlen <<< */
function captainChair(K) {
  const cx = 0, cz = 20.2;
  K.disc(cx, cz, 0.55, 1.3);
  if (!K.view) return;
  const col = K.team ? 0x8a3a30 : 0x3a5080;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.3, 0.42, 0.45, 16), cx, 0.22, cz), 0x3a4250));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.9, 0.16, 0.8), cx, 0.53, cz), col));
  K.geo('fabric', colored(at(new THREE.BoxGeometry(0.9, 0.85, 0.16), cx, 1.0, cz + 0.38), col));
  for (const s of [-1, 1]) {
    K.geo('metal', colored(at(new THREE.BoxGeometry(0.14, 0.12, 0.7), cx + s * 0.52, 0.78, cz - 0.02), 0x3a4250));
    K.geo('glow', colored(at(new THREE.BoxGeometry(0.1, 0.01, 0.22), cx + s * 0.52, 0.845, cz - 0.18), TEAM[K.team]));
  }
  // dais ring on the floor
  K.geo('glow', colored(new THREE.RingGeometry(1.55, 1.65, 48).rotateX(-Math.PI / 2).translate(cx, 0.012, cz), darken(TEAM[K.team], 0.35)));
  if (K.team === 0) {   // the ship's cat, asleep on the seat
    const fur = 0xe0802a;
    K.geo('fabric', colored(new THREE.SphereGeometry(0.2, 14, 10).scale(1.35, 0.6, 1).translate(cx, 0.68, cz - 0.02), fur));
    K.geo('fabric', colored(new THREE.SphereGeometry(0.1, 12, 10).translate(cx + 0.2, 0.7, cz - 0.12), fur));
    for (const s of [-1, 1]) K.geo('fabric', colored(new THREE.ConeGeometry(0.035, 0.07, 6).translate(cx + 0.22 + s * 0.04, 0.8, cz - 0.12 + s * 0.03), darken(fur, 0.2)));
    K.geo('fabric', colored(new THREE.TorusGeometry(0.2, 0.035, 6, 14, 2.4).rotateX(Math.PI / 2).translate(cx - 0.02, 0.63, cz - 0.04), darken(fur, 0.1)));
  } else {   // a mug on the armrest
    K.geo('paint', colored(at(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 12), cx + 0.52, 0.89, cz + 0.12), 0xf4f0e8));
    K.geo('paint', colored(new THREE.TorusGeometry(0.03, 0.008, 6, 10).rotateY(Math.PI / 2).translate(cx + 0.52, 0.89, cz + 0.17), 0xf4f0e8));
  }
}
function holoTable(K, x, z) {
  K.disc(x, z, 0.75, 1.0);
  if (!K.view) return;
  K.geo('metal', colored(at(new THREE.CylinderGeometry(0.8, 0.55, 1.0, 20), x, 0.5, z), 0x3a4250));
  K.geo('glow', colored(at(new THREE.CylinderGeometry(0.7, 0.7, 0.02, 20), x, 1.01, z), darken(CORE, 0.4)));
  K.holos.push(new THREE.Vector3(x * K.s, 1.75, z * K.s));
}
function crates(K, x0, z0, x1, z1, h, col = 0x5a6474) {
  K.solid([x0, 0, z0], [x1, h, z1]);
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, h, z1], 'crate', col, { solid: false, uv: 1.2 });
  K.geo('glow', colored(boxAt([x0 + 0.1, h * 0.5 - 0.03, z0 - 0.01], [x1 - 0.1, h * 0.5 + 0.03, z0]), TEAM[K.team]));
}
function planter(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 0.95, z1], 'low');
  if (!K.view) return;
  K.box([x0, 0, z0], [x1, 0.95, z1], 'wall', 0xd8dce4, { solid: false });
  K.geo('leaf', colored(boxAt([x0 + 0.06, 0.95, z0 + 0.06], [x1 - 0.06, 0.98, z1 - 0.06]), 0x3a2a1a));
  const rnd = lcg(Math.round(x0 * 7 + z0 * 13) >>> 0);
  for (let i = 0; i < 9; i++) {
    const x = x0 + 0.25 + rnd() * (x1 - x0 - 0.5), z = z0 + 0.2 + rnd() * (z1 - z0 - 0.4), hh = 0.4 + rnd() * 0.7;
    K.geo('leaf', colored(new THREE.ConeGeometry(0.12 + rnd() * 0.1, hh, 5).translate(x, 0.95 + hh / 2, z), rnd() < 0.5 ? 0x3a8a4a : 0x5aa85a));
  }
}
function pot(K, x, z, h = 1.25) {
  K.disc(x, z, 0.34, 0.6);
  if (!K.view) return;
  K.geo('wall', colored(at(new THREE.CylinderGeometry(0.36, 0.28, 0.6, 14), x, 0.3, z), 0xe8ecf2));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, l = h - 0.5;
    K.geo('leaf', colored(new THREE.ConeGeometry(0.1, l, 4).translate(0, l / 2, 0).rotateZ(0.35 * Math.cos(a)).rotateX(0.35 * Math.sin(a)).translate(x, 0.58, z), 0x4a9a5a));
  }
}
function bench(K, x0, z0, x1, z1) {
  K.solid([x0, 0, z0], [x1, 0.55, z1], 'low');
  if (!K.view) return;
  K.box([x0, 0.4, z0], [x1, 0.55, z1], 'fabric', 0x3a4a6a, { solid: false });
  K.box([x0 + 0.1, 0, z0 + 0.1], [x1 - 0.1, 0.4, z1 - 0.1], 'metal', 0x4a5260, { solid: false });
}
function label(K, key, w, h, x, y, z, nx, nz) {
  if (!K.view) return;
  K.geo('label', colored(turn(panel(w, h, labelUV(key)), nx, nz).translate(x, y, z), 0xffffff));
}

// ------------------------------------------------------------------ the deck (north half)
function bridge(K) {
  // window wall at the bow, side walls with doors to the promenades, front wall with three doors
  windowWall(K, -16.4, 24, 16.4, 24.6, 5.9, 0.9, 4.9);
  wall(K, -16.4, 15.2, 16.4, 15.6, 5.5, [[-1.4, 1.4], [-10.6, -8.4], [8.4, 10.6]]);
  wall(K, 16, 15.6, 16.4, 24, 5.5, [[18.6, 20.8]]);
  wall(K, -16.4, 15.6, -16, 24, 5.5, [[18.6, 20.8]]);
  K.solid([-16.4, 5.5, 15.2], [16.4, 5.9, 24.6], 'roof');
  captainChair(K);
  console_(K, -4.8, 16.5, -1.7, 17.5, 1.05, [0, 1], 0);
  console_(K, 1.7, 16.5, 4.8, 17.5, 1.05, [0, 1], 1);
  console_(K, 14.7, 21.6, 16, 23.6, 1.15, [-1, 0], 2);
  console_(K, -16, 15.6, -14.7, 17.4, 1.15, [1, 0], 3);
  console_(K, 7.6, 19.8, 9.6, 21.0, 1.15, [0, -1], 4);
  holoTable(K, -8.5, 20.4);
  for (const [x, z, r] of [[-3.2, 16.0, 0], [3.2, 16.0, 0], [15.0, 22.6, Math.PI / 2], [8.6, 21.6, Math.PI]]) chair(K, x, z, r);
  if (!K.view) return;
  // ceiling with light panels, name over the window, team plate on the front wall
  K.geo('ceiling', colored(worldUV(face([-16.4, 5.5, 15.2], [16.4, 5.5, 15.2], [16.4, 5.5, 24.6], [-16.4, 5.5, 24.6], [0, -1, 0]), 4), 0xb8c0cc));
  for (const x of [-10, -3.5, 3.5, 10]) for (const z of [17.6, 21.8]) {
    K.geo('glow', colored(boxAt([x - 1.6, 5.42, z - 0.5], [x + 1.6, 5.47, z + 0.5]), PANEL));
    lamp(K, x, 5.0, z, PANEL, 1.5, 10);
  }
  lamp(K, 0, 1.2, 23.4, TEAM[K.team], 1.2, 9);
  label(K, LABEL.halcyon, 6, 1.0, 0, 5.35, 23.85, 0, -1);
  label(K, K.team ? LABEL.bravo : LABEL.alpha, 3.2, 0.9, -5, 4.2, 15.58, 0, 1);
  label(K, LABEL.bridge, 3.2, 0.9, 5, 4.2, 15.58, 0, 1);
  K.geo('glow', colored(boxAt([-16, 0, 23.0], [16, 0.02, 23.15]), darken(TEAM[K.team], 0.3)));
}

function mess(K) {   // north-east room (x 2.2..16, z 9.4..15.2)
/* >>> LUECKE: Zeilen 240-740 fehlen <<< */