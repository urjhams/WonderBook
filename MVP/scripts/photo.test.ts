// node scripts/photo.test.ts — a noisy disc on a soft gradient must trace to its outline ONCE (no doubled edge, no texture).
import assert from 'node:assert/strict';
import { traceEdges } from '../src/vectorise.ts';
const w = 160, h = 140, cx = 82, cy = 70, R = 38, px = new Uint8ClampedArray(w * h * 4);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = (y * w + x) * 4, inDisc = Math.hypot(x - cx, y - cy) <= R, n = rnd() * 24;
  const rgb = inDisc ? [200, 70, 60] : [230 - x * 0.25, 220 - y * 0.2, 190 + x * 0.1]; // red ball on a warm table
  for (let k = 0; k < 3; k++) px[i + k] = rgb[k] + n;
  px[i + 3] = 255;
}
const t = traceEdges(px, w, h);
const len = t.paths.reduce((s, p) => s + p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);
const circ = 2 * Math.PI * R;
assert.ok(t.paths.length >= 1 && t.paths.length < 12, 'strokes 1..11, got ' + t.paths.length);
assert.ok(Math.abs(len - circ) / circ < 0.25, 'length ~' + circ.toFixed(0) + ' (once, not doubled), got ' + len.toFixed(1));
const off = t.paths.flat().map(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - R)).reduce((a, b) => Math.max(a, b), 0);
assert.ok(off < 4, 'points on the rim, max off ' + off.toFixed(1));
console.log('ok', t.paths.length, 'stroke(s), length', len.toFixed(1), 'circumference', circ.toFixed(1), 'max off-rim', off.toFixed(1));
