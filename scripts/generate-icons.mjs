import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from './png-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(root, { recursive: true });

function render(size) {
  const px = new Uint8Array(size * size * 4);
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const sa = a / 255;
    const da = px[i + 3] / 255;
    const out = sa + da * (1 - sa);
    if (out <= 0) return;
    px[i] = Math.round((r * sa + px[i] * da * (1 - sa)) / out);
    px[i + 1] = Math.round((g * sa + px[i + 1] * da * (1 - sa)) / out);
    px[i + 2] = Math.round((b * sa + px[i + 2] * da * (1 - sa)) / out);
    px[i + 3] = Math.round(out * 255);
  };
  const fill = (fn, r, g, b, a = 255) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) if (fn(x + 0.5, y + 0.5)) set(x, y, r, g, b, a);
    }
  };
  const circle = (cx, cy, rad, r, g, b) => {
    fill((x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad, r, g, b);
  };
  const roundRect = (rx, ry, rw, rh, radius, r, g, b) => {
    fill((x, y) => {
      if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) return false;
      const cx = Math.min(Math.max(x, rx + radius), rx + rw - radius);
      const cy = Math.min(Math.max(y, ry + radius), ry + rh - radius);
      return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius;
    }, r, g, b);
  };

  fill(() => true, 12, 14, 20);
  const pad = size * 0.1;
  roundRect(pad, pad, size - pad * 2, size - pad * 2, size * 0.12, 16, 26, 44);
  const cells = 6;
  const inner = size - pad * 2;
  for (let i = 1; i < cells; i += 1) {
    const gx = Math.round(pad + (inner * i) / cells);
    const gy = Math.round(pad + (inner * i) / cells);
    for (let t = Math.round(pad); t < size - pad; t += 1) {
      set(gx, t, 148, 168, 204, 70);
      set(t, gy, 148, 168, 204, 70);
    }
  }

  const u = (nx, ny) => [pad + inner * nx, pad + inner * ny];
  const [px1, py1] = u(0.28, 0.3);
  roundRect(px1 - size * 0.07, py1 - size * 0.055, size * 0.16, size * 0.1, size * 0.03, 243, 154, 46);
  for (let line = 0; line < 3; line += 1) {
    const y = py1 - size * 0.03 + line * size * 0.028;
    for (let x = px1 - size * 0.05; x < px1 + size * 0.055; x += 1) set(Math.round(x), Math.round(y), 255, 255, 255);
  }
  const [vx, vy] = u(0.3, 0.62);
  circle(vx, vy, size * 0.07, 61, 206, 87);
  circle(vx, vy, size * 0.025, 255, 255, 255);
  const [bx, by] = u(0.68, 0.32);
  roundRect(bx - size * 0.075, by - size * 0.075, size * 0.15, size * 0.15, size * 0.04, 76, 141, 255);
  circle(bx, by, size * 0.04, 255, 255, 255);
  const [yx, yy] = u(0.58, 0.58);
  roundRect(yx - size * 0.06, yy - size * 0.06, size * 0.12, size * 0.12, size * 0.03, 242, 194, 0);
  const [sx, sy] = u(0.72, 0.74);
  roundRect(sx - size * 0.055, sy - size * 0.055, size * 0.11, size * 0.11, size * 0.028, 255, 93, 82);

  const ax = pad + inner * 0.84;
  const ay = pad + inner * 0.16;
  fill((x, y) => {
    if (y < ay || y > ay + size * 0.09) return false;
    const t = (y - ay) / (size * 0.09);
    const half = size * 0.045 * t;
    return Math.abs(x - ax) <= half;
  }, 255, 59, 48);

  return px;
}

const outputs = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
];

for (const [name, size] of outputs) {
  writeFileSync(join(root, name), encodePng(size, size, render(size)));
  console.log('wrote', name);
}
