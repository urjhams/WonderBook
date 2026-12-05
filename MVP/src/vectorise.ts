// Centerline tracer: pixels -> ordered pencil strokes, so technique (a) can run on PNGs (ElevenLabs output, scans).
// Outline tracers (potrace-style) give doubled contours around every line; thinning to a 1px skeleton first avoids that.
export type Pt = [number, number];
export type Traced = { paths: Pt[][]; strokeWidth: number; width: number; height: number };

function otsu(lum: Float32Array) {
  const hist = new Float64Array(256);
  for (const v of lum) hist[Math.max(0, Math.min(255, v | 0))]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = lum.length - wB; if (!wF) break;
    sumB += i * hist[i];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) { best = between; t = i; }
  }
  return t;
}

function morph(src: Uint8Array, w: number, h: number, grow: boolean) {
  const out = new Uint8Array(src.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    let any = 0, all = 1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = src[i + dy * w + dx]; any |= v; all &= v; }
    out[i] = grow ? any : all;
  }
  return out;
}

function dropSpecks(img: Uint8Array, w: number, minPx: number) {
  const seen = new Uint8Array(img.length);
  for (let s = 0; s < img.length; s++) {
    if (!img[s] || seen[s]) continue;
    const comp = [s]; seen[s] = 1;
    for (let k = 0; k < comp.length; k++) for (const o of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
      const n = comp[k] + o; if (img[n] && !seen[n]) { seen[n] = 1; comp.push(n); }
    }
    if (comp.length < minPx) for (const i of comp) img[i] = 0;
  }
}

// Zhang-Suen thinning, in place. Border pixels must be 0.
function thin(img: Uint8Array, w: number, h: number) {
  const del: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const step of [0, 1]) {
      del.length = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (!img[i]) continue;
        const p = [img[i - w], img[i - w + 1], img[i + 1], img[i + w + 1], img[i + w], img[i + w - 1], img[i - 1], img[i - w - 1]];
        const B = p.reduce((a, b) => a + b, 0); if (B < 2 || B > 6) continue;
        let A = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
        if (A !== 1) continue;
        const [p2, , p4, , p6, , p8] = p;
        if (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
        del.push(i);
      }
      for (const i of del) img[i] = 0;
      if (del.length) changed = true;
    }
  }
}

const plen = (p: Pt[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  if (dist(a, b) < 1e-6) { // closed loop: split at the point farthest from the start
    let at = 1; pts.forEach((p, i) => { if (dist(p, a) > dist(pts[at], a)) at = i; });
    return [...rdp(pts.slice(0, at + 1), eps).slice(0, -1), ...rdp(pts.slice(at), eps)];
  }
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  let max = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > max) { max = d; at = i; }
  }
  return max <= eps ? [a, b] : [...rdp(pts.slice(0, at + 1), eps).slice(0, -1), ...rdp(pts.slice(at), eps)];
}


/** 1px skeleton -> polylines: open strokes walked from their ends, then closed loops. Short spurs dropped. */
function walkSkeleton(ink: Uint8Array, w: number, h: number, minStroke: number): Pt[][] {
  const N = w * h;
  const N8 = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // 4-neighbours first keeps walks on the line
  const deg = (i: number) => N8.reduce((d, o) => d + ink[i + o], 0);
  const seen = new Uint8Array(N), lines: Pt[][] = [];
  const walk = (s: number) => {
    const out: number[] = [s]; seen[s] = 1;
    for (let cur = s; ;) {
      const n = N8.map(o => cur + o).find(n => ink[n] && !seen[n]);
      if (n === undefined) { if (out.length > 3 && N8.some(o => cur + o === s)) out.push(s); break; } // close loops
      seen[n] = 1; out.push(n); cur = n;
    }
    // short walks are spurs off a line, unless they are a whole component on their own (dot eyes, full stops)
    const alone = () => out.every(i => N8.every(o => !ink[i + o] || out.includes(i + o)));
    if (out.length >= minStroke || alone()) lines.push(rdp(out.map(i => [i % w, (i / w) | 0] as Pt), 0.9));
  };
  for (let i = 0; i < N; i++) if (ink[i] && !seen[i] && deg(i) === 1) walk(i); // open strokes from their ends
  for (let i = 0; i < N; i++) if (ink[i] && !seen[i]) walk(i); // then closed loops
  void h;
  return lines;
}

/** Drawing order: longest first, then the nearest stroke end next (reversed if its far end is nearer). */
function orderStrokes(lines: Pt[][]): Pt[][] {
  const left = [...lines].sort((a, b) => plen(b) - plen(a)), paths: Pt[][] = [];
  for (let cur = left.shift(); cur; ) {
    paths.push(cur);
    const end = cur[cur.length - 1];
    let bi = -1, bd = Infinity, rev = false;
    left.forEach((p, i) => { const d0 = dist(end, p[0]), d1 = dist(end, p[p.length - 1]); if (Math.min(d0, d1) < bd) { bd = Math.min(d0, d1); bi = i; rev = d1 < d0; } });
    cur = bi < 0 ? undefined : left.splice(bi, 1)[0];
    if (cur && rev) cur.reverse();
  }
  return paths;
}

const luma = (rgba: Uint8ClampedArray, i: number) => {
  const a = rgba[i * 4 + 3] / 255;
  return 255 - a * (255 - (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]));
};

/** rgba pixels -> strokes in a plausible drawing order (longest first, then nearest next). */
export function traceBitmap(rgba: Uint8ClampedArray, w: number, h: number, minStroke = 6): Traced {
  const N = w * h, lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = luma(rgba, i);
  const T = Math.min(otsu(lum), 140); // ponytail: global threshold; adaptive (per-tile) if scans have uneven lighting
  let ink = new Uint8Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) ink[y * w + x] = lum[y * w + x] <= T ? 1 : 0;
  ink = morph(morph(ink, w, h, true), w, h, false); // close pencil grain so a line thins to one stroke, not a ladder
  dropSpecks(ink, w, 12);
  let inkPx = 0; for (const v of ink) inkPx += v;
  thin(ink, w, h);
  let skelPx = 0; for (const v of ink) skelPx += v;
  const paths = orderStrokes(walkSkeleton(ink, w, h, minStroke));
  return { paths, strokeWidth: Math.max(1.5, Math.min(8, inkPx / Math.max(1, skelPx))), width: w, height: h };
}

/** Separable box blur, radius r, one pass (edges clamp). */
function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))];
    tmp[y * w + x] = s / n;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
    out[y * w + x] = s / n;
  }
  return out;
}

export const EDGE = { blurR: 2, keepLo: 0.03, keepHi: 0.07, lowRatio: 0.45, floor: 14, minLen: 12, maxStrokes: 140, width: 3 };

/** Photo pixels -> outline strokes (Canny-ish: blur, Sobel, non-max suppression, hysteresis), then the same thin/walk/order. */
export function traceEdges(rgba: Uint8ClampedArray, w: number, h: number, opts: { detail?: number } = {}): Traced {
  const P = EDGE, detail = Math.max(0, Math.min(1, opts.detail ?? 0.5)), N = w * h;
  let lum = new Float32Array(N);
  for (let i = 0; i < N; i++) lum[i] = luma(rgba, i);
  lum = boxBlur(boxBlur(lum, w, h, P.blurR), w, h, P.blurR); // two box passes ~ gaussian
  const mag = new Float32Array(N), dir = new Uint8Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, L = (o: number) => lum[i + o];
    const gx = L(-w + 1) + 2 * L(1) + L(w + 1) - L(-w - 1) - 2 * L(-1) - L(w - 1);
    const gy = L(w - 1) + 2 * L(w) + L(w + 1) - L(-w - 1) - 2 * L(-w) - L(-w + 1);
    mag[i] = Math.hypot(gx, gy) / 4;
    const a = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180; // 0..180, quantised to 4 directions
    dir[i] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
  }
  const nms = new Float32Array(N), off = [1, w + 1, w, w - 1];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, o = off[dir[i]], m = mag[i];
    if (m >= mag[i + o] && m >= mag[i - o]) nms[i] = m;
  }
  // keep roughly the strongest keep% of pixels as seeds; weaker ones join only if connected (hysteresis)
  const keep = P.keepLo + (P.keepHi - P.keepLo) * detail;
  const hist = new Uint32Array(1024); let top = 0;
  for (const v of nms) { const b = Math.min(1023, v * 4 | 0); hist[b]++; top = Math.max(top, v); }
  let hi = 0;
  for (let b = 1023, acc = 0; b >= 0; b--) { acc += hist[b]; if (acc >= keep * N) { hi = b / 4; break; } }
  hi = Math.max(hi, P.floor * (1.4 - 0.8 * detail));
  const lo = hi * P.lowRatio;
  let ink = new Uint8Array(N); const stack: number[] = [];
  for (let i = 0; i < N; i++) if (nms[i] >= hi) { ink[i] = 1; stack.push(i); }
  const N8 = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  while (stack.length) { const i = stack.pop()!; for (const o of N8) { const n = i + o; if (!ink[n] && nms[n] >= lo) { ink[n] = 1; stack.push(n); } } }
  for (let x = 0; x < w; x++) ink[x] = ink[(h - 1) * w + x] = 0;
  for (let y = 0; y < h; y++) ink[y * w] = ink[y * w + w - 1] = 0;
  ink = morph(morph(ink, w, h, true), w, h, false); // bridge 1px gaps so an outline stays one stroke
  dropSpecks(ink, w, P.minLen);
  thin(ink, w, h);
  const lines = walkSkeleton(ink, w, h, 6).filter(p => plen(p) >= P.minLen)
    .sort((a, b) => plen(b) - plen(a)).slice(0, P.maxStrokes);
  return { paths: orderStrokes(lines), strokeWidth: P.width, width: w, height: h };
}

/** Smooth polyline -> SVG path data (quadratic through midpoints, hand-drawn feel). */
export function toD(p: Pt[]) {
  const r = (n: number) => Math.round(n * 10) / 10;
  if (p.length === 1) return `M${r(p[0][0])} ${r(p[0][1])} l0.1 0`; // dot
  if (p.length < 3) return `M${p.map(q => q.map(r).join(' ')).join(' L')}`;
  let d = `M${r(p[0][0])} ${r(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += ` Q${r(p[i][0])} ${r(p[i][1])} ${r((p[i][0] + p[i + 1][0]) / 2)} ${r((p[i][1] + p[i + 1][1]) / 2)}`;
  const l = p[p.length - 1];
  return d + ` L${r(l[0])} ${r(l[1])}`;
}

/** Browser: image URL -> SVG string in the art contract (wash = the picture's colour, ink = traced strokes). Nothing leaves the tab. */
export async function traceImage(src: string, side = 420): Promise<{ svg: string; strokes: number }> {
  const img = new Image(); img.src = src; await img.decode();
  const ar = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
  const w = Math.round(ar >= 1 ? side : side * ar), h = Math.round(ar >= 1 ? side / ar : side);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h);
  const t = traceBitmap(data.data, w, h);
  // wash: keep only coloured (saturated, not dark) pixels of the original
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
    if (mx < 90 || (mx - mn) / (mx || 1) < 0.15) px[i + 3] = 0;
  }
  g.putImageData(data, 0, 0);
  return { svg: toSvg(t, c.toDataURL()), strokes: t.paths.length };
}

function toSvg(t: Traced, wash: string, opacity?: number) {
  const { width: w, height: h } = t;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><g class="wash"><image href="${wash}" width="${w}" height="${h}"${opacity ? ` opacity="${opacity}"` : ''}/></g>`
    + `<g class="ink" fill="none" stroke="#2b2724" stroke-width="${t.strokeWidth.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round">`
    + t.paths.map(p => `<path d="${toD(p)}"/>`).join('') + '</g></svg>';
}

/** Browser: photo URL -> picture-book pencil sketch in the art contract (pastel watercolour wash + traced outline). Nothing leaves the tab. */
export async function tracePhoto(src: string, side = 480, opts: { detail?: number } = {}): Promise<{ svg: string; strokes: number; ms: number }> {
  const t0 = performance.now();
  const img = new Image(); img.src = src; await img.decode();
  const ar = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
  const w = Math.round(ar >= 1 ? side : side * ar), h = Math.round(ar >= 1 ? side / ar : side);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const t = traceEdges(g.getImageData(0, 0, w, h).data, w, h, opts);
  // wash: tiny copy blown back up = soft colour blobs; then desaturate, lighten toward paper, posterize
  const sw = Math.max(1, Math.round(w / 8)), sh = Math.max(1, Math.round(h / 8));
  const s = document.createElement('canvas'); s.width = sw; s.height = sh;
  const sg = s.getContext('2d')!; sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, sw, sh);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h), px = data.data, paper = [255, 250, 240], q = 255 / 4; // 5 levels
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    for (let k = 0; k < 3; k++) {
      const v = (px[i + k] * 0.6 + y * 0.4) * 0.55 + paper[k] * 0.45;
      px[i + k] = Math.round(v / q) * q * 0.5 + v * 0.5; // half-posterized: flat-ish pools without harsh bands
    }
    px[i + 3] = 255;
  }
  g.putImageData(data, 0, 0);
  return { svg: toSvg(t, c.toDataURL('image/jpeg', 0.85), 0.7), strokes: t.paths.length, ms: Math.round(performance.now() - t0) };
}
