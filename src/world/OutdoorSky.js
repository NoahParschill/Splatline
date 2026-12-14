// Bake a band of wind-swept clouds into the sky panorama once, with a bright edge on the
// sunward side. Each octave wraps horizontally so there is no seam behind the dome.
import { lcg } from './ViewKit.js';

const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (t) => Math.max(0, Math.min(1, t));

export function cloudSky(g, w, h, sun, { seed, shade, light, cover = 0.53, stretch = 2, radius = 0.015 }) {
  const rng = lcg(seed);
  const xSun = ((Math.atan2(sun.z, -sun.x) / (Math.PI * 2) + 1) % 1) * w;
  const ySun = Math.acos(sun.y) * h / Math.PI;
  const start = Math.round(h * 0.1), rows = Math.round(h * 0.39);
  const field = new Float32Array(w * rows);
  let weight = 1, total = 0;
  for (let n = 8; n <= 256; n *= 2) {
    const step = n * stretch / w;
    const grid = Float32Array.from({ length: n * (Math.ceil(rows * step) + 1) }, rng);
    for (let y = 0; y < rows; y++) {
      const row = Math.floor(y * step), fy = smooth(y * step - row);
      for (let x = 0; x < w; x++) {
        const u = x * n / w, i = Math.floor(u), fx = smooth(u - i);
        const a = row * n + i, b = row * n + (i + 1) % n;
        const top = grid[a] + fx * (grid[b] - grid[a]);
        const bottom = grid[a + n] + fx * (grid[b + n] - grid[a + n]);
        field[y * w + x] += (top + fy * (bottom - top)) * weight;
      }
    }
    total += weight;
    weight *= 0.62;
  }
  const image = g.getImageData(0, start, w, rows), data = image.data;
  for (let y = 2; y < rows - 2; y++) {
    const fade = smooth(clamp(Math.min(y, rows - y) / (0.18 * rows)));
    const dy = y + start > ySun ? -2 : 2;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, f = field[i] / total;
      const alpha = smooth(clamp((f - cover) * 6)) * fade;
      if (!alpha) continue;
      const lit = clamp(0.55 + 3 * (cover + 0.12 - f) + 5 * (f - field[i + dy * w] / total));
      for (let k = 0; k < 3; k++) {
        const c = shade[k] + (light[k] - shade[k]) * lit;
        data[4 * i + k] += alpha * (c - data[4 * i + k]);
      }
    }
  }
  g.putImageData(image, 0, start);
  if (!radius) return;   // moonlit maps provide their own disc
  // Match SphereGeometry's latitude distortion. Wrap the corona too, especially at sunset.
  const r = radius * h;
  for (const x of [xSun - w, xSun, xSun + w]) {
    g.save();
    g.translate(x, ySun);
    g.scale(1 / Math.sqrt(1 - sun.y ** 2), 1);
    const halo = g.createRadialGradient(0, 0, r, 0, 0, h * 0.35);
    halo.addColorStop(0, 'rgba(255,251,215,0.98)');
    halo.addColorStop(0.11, 'rgba(255,230,174,0.55)');
    halo.addColorStop(0.45, 'rgba(255,213,151,0.16)');
    halo.addColorStop(1, 'rgba(255,194,130,0)');
    g.fillStyle = halo;
    g.fillRect(-h, -h, 2 * h, 2 * h);
    g.fillStyle = '#fffde8';
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.restore();
  }
}
