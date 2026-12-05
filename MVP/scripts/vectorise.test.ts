// node scripts/vectorise.test.ts — a 4px-thick square outline must trace to ONE closed centerline, not a doubled contour.
import assert from 'node:assert/strict';
import { traceBitmap } from '../src/vectorise.ts';
const w = 80, h = 80, px = new Uint8ClampedArray(w * h * 4).fill(255);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const onEdge = (x >= 20 && x <= 60 && y >= 20 && y <= 60) && !(x >= 24 && x <= 56 && y >= 24 && y <= 56);
  if (onEdge) px.fill(30, (y * w + x) * 4, (y * w + x) * 4 + 3);
}
for (let y = 8; y < 13; y++) for (let x = 8; x < 13; x++) px.fill(30, (y * w + x) * 4, (y * w + x) * 4 + 3); // a 5px dot eye
const t = traceBitmap(px, w, h);
const dots = t.paths.filter(p => p.length <= 2);
assert.equal(dots.length, 1, 'dot kept, got ' + dots.length);
t.paths = t.paths.filter(p => p.length > 2);
const len = t.paths.reduce((s, p) => s + p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);
assert.equal(t.paths.length, 1, 'one stroke, got ' + t.paths.length);
assert.ok(len > 120 && len < 160, 'centerline length ~144, got ' + len.toFixed(1)); // (58-22)*4
assert.ok(t.strokeWidth > 3 && t.strokeWidth < 6, 'stroke width ~4.5, got ' + t.strokeWidth.toFixed(2));
console.log('ok', t.paths.length, 'stroke, length', len.toFixed(1), 'width', t.strokeWidth.toFixed(2));
