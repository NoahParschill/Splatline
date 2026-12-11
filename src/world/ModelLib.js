// Models built in Blender (tools/blender/*.py -> assets/models/*.glb). Each top-level node of a GLB
// is one model (e.g. 'gun_spring'); its meshes are merged per material name, and the material name
// is a ROLE ('metal', 'poly', 'accent' ...) that the game fills with its own materials, so the
// models take the game's lighting, colours and quality settings.
// The geometry is shared by every copy and flagged userData.shared, so views that free their own
// geometry on dispose leave it alone. When a GLB is missing (Node tests, a failed load) the
// builders fall back to their procedural models.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LIB = new Map();   // model name -> [[role, BufferGeometry], ...]

function addScene(scene) {
  scene.updateMatrixWorld(true);
  for (const root of scene.children) {
    const inv = root.matrixWorld.clone().invert();
    const byRole = new Map();
    const m = new THREE.Matrix4();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const role = o.material?.name || 'default';
      const g = o.geometry.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      if (!byRole.has(role)) byRole.set(role, []);
      byRole.get(role).push(g);
    });
    const parts = [];
    for (const [role, list] of byRole) {
      const g = list.length > 1 ? mergeGeometries(list) : list[0];
      g.computeBoundingSphere();
      g.computeBoundingBox();
      g.userData.shared = true;
      parts.push([role, g]);
    }
    LIB.set(root.name, parts);
  }
}

// Browser: load the GLBs (a failed one is skipped: its models fall back to procedural ones).
export async function loadModelLib(urls) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  await Promise.all(urls.map(async (u) => {
    try { addScene((await loader.loadAsync(u)).scene); } catch (e) { console.warn(`model library: ${u} not loaded (${e.message})`); }
  }));
}

// Node (tools, audits): parse GLB bytes.
export async function parseModelLib(arrayBuffer) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(arrayBuffer, '');
  addScene(gltf.scene);
}

export const hasModel = (name) => LIB.has(name);
export const modelParts = (name) => LIB.get(name) || null;

// A group with one mesh per role; matFor(role) gives the material (null/undefined skips the role).
export function modelGroup(name, matFor) {
  const parts = LIB.get(name);
  if (!parts) return null;
  const g = new THREE.Group();
  g.name = name;
  for (const [role, geo] of parts) {
    const mat = matFor(role);
    if (!mat) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${name}:${role}`;
    g.add(mesh);
  }
  return g;
}
