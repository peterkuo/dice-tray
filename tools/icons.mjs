// Geometric hexagonal D20 icosahedron facet icon for Dice Tray.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}

const BG = 0x2f4d43;
const DIE = 0xfaf5e8;
const CENTER = 0xf0e6ce;
const LINE = 0x8f6b32;

const hex = [
  [0.50, 0.14],
  [0.81, 0.32],
  [0.81, 0.68],
  [0.50, 0.86],
  [0.19, 0.68],
  [0.19, 0.32]
];
const tri = [
  [0.50, 0.28],
  [0.70, 0.63],
  [0.30, 0.63]
];

const edges = [
  [hex[0], hex[1]], [hex[1], hex[2]], [hex[2], hex[3]],
  [hex[3], hex[4]], [hex[4], hex[5]], [hex[5], hex[0]],
  [tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]],
  [hex[0], tri[0]], [hex[1], tri[0]], [hex[1], tri[1]],
  [hex[2], tri[1]], [hex[3], tri[1]], [hex[3], tri[2]],
  [hex[4], tri[2]], [hex[5], tri[2]], [hex[5], tri[0]]
];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;
      let col = BG;

      if (pointInPoly(px, py, hex)) {
        col = pointInPoly(px, py, tri) ? CENTER : DIE;
        for (const [a, b] of edges) {
          if (distToSeg(px, py, a[0], a[1], b[0], b[1]) <= 0.011) {
            col = LINE;
            break;
          }
        }
      }

      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
