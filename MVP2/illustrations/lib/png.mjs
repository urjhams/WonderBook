// Dependency-free PNG helpers: decode → RGBA, encode, validate transparency/cropping, trim, split sheets.
import zlib from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CH = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decode(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let o = 8, w, h, depth, ct, interlace; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; interlace = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (depth !== 8 || !(ct in CH) || interlace) throw new Error(`unsupported PNG (depth ${depth}, colour type ${ct}, interlace ${interlace})`);
  const bpp = CH[ct], stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * h); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), cur = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = i * bpp, t = i * 4;
    if (ct === 6) px.copy(rgba, t, s, s + 4);
    else if (ct === 2) { px.copy(rgba, t, s, s + 3); rgba[t + 3] = 255; }
    else if (ct === 0) { rgba[t] = rgba[t + 1] = rgba[t + 2] = px[s]; rgba[t + 3] = 255; }
    else { rgba[t] = rgba[t + 1] = rgba[t + 2] = px[s]; rgba[t + 3] = px[s + 1]; }
  }
  return { width: w, height: h, data: rgba, hadAlpha: ct === 6 || ct === 4 };
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), t = Buffer.from(type, 'ascii'), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };

export function encode({ width, height, data }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function crop(img, x0, y0, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(out, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
  return { width: w, height: h, data: out };
}

// Bounding box of pixels with alpha > threshold.
export function bbox(img, thr = 8) {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++)
    if (img.data[(y * img.width + x) * 4 + 3] > thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Checks for an isolated asset. Returns { ok, issues[], stats }.
export function validate(img, { needTransparent = true } = {}) {
  const issues = []; const n = img.width * img.height; let clear = 0, partial = 0;
  for (let i = 0; i < n; i++) { const a = img.data[i * 4 + 3]; if (a < 8) clear++; else if (a < 248) partial++; }
  const clearPct = clear / n;
  if (needTransparent && clearPct < 0.05) issues.push('no transparent background');
  const b = bbox(img);
  if (!b) issues.push('image is empty');
  else if (needTransparent) {
    const touches = [b.x <= 1 && 'left', b.y <= 1 && 'top', b.x + b.w >= img.width - 1 && 'right', b.y + b.h >= img.height - 1 && 'bottom'].filter(Boolean);
    if (touches.length) issues.push('drawing touches the ' + touches.join('/') + ' edge (may be cropped)');
    if (b.w * b.h < n * 0.02) issues.push('drawing is very small');
  }
  // Interior white kept? count opaque near-white pixels.
  let white = 0; for (let i = 0; i < n; i++) { const t = i * 4; if (img.data[t + 3] > 248 && img.data[t] > 235 && img.data[t + 1] > 235 && img.data[t + 2] > 235) white++; }
  return { ok: !issues.length, issues, stats: { transparentPct: +(clearPct * 100).toFixed(1), softEdgePct: +(partial / n * 100).toFixed(1), opaqueWhitePct: +(white / n * 100).toFixed(1), bbox: b } };
}

export function trim(img, pad = 16) {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 8) img.data[i] = 0;   // drop faint halo pixels
  const b = bbox(img); if (!b) return img;
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return crop(img, x, y, Math.min(img.width, b.x + b.w + pad) - x, Math.min(img.height, b.y + b.h + pad) - y);
}

// Split a sheet into separate drawings: connected components of "ink" (non-transparent, or non-white on opaque
// sheets) on a downsampled grid, with nearby blobs merged, sorted in reading order.
export function splitSheet(img, { cell = 8, mergeGap = 3, minArea = 0.004 } = {}) {
  const opaque = !img.hadAlpha || bbox(img)?.w === img.width;
  const ink = i => { const t = i * 4, d = img.data; return opaque ? (d[t] < 230 || d[t + 1] < 230 || d[t + 2] < 230) : d[t + 3] > 16; };
  const gw = Math.ceil(img.width / cell), gh = Math.ceil(img.height / cell), g = new Uint8Array(gw * gh);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (ink(y * img.width + x)) g[((y / cell) | 0) * gw + ((x / cell) | 0)] = 1;
  const lab = new Int32Array(gw * gh).fill(-1), boxes = [];
  for (let s = 0; s < g.length; s++) {
    if (!g[s] || lab[s] >= 0) continue;
    const id = boxes.length, box = { x0: gw, y0: gh, x1: 0, y1: 0, n: 0 }, st = [s]; lab[s] = id;
    while (st.length) {
      const c = st.pop(), cx = c % gw, cy = (c / gw) | 0; box.n++;
      box.x0 = Math.min(box.x0, cx); box.y0 = Math.min(box.y0, cy); box.x1 = Math.max(box.x1, cx); box.y1 = Math.max(box.y1, cy);
      for (let dy = -mergeGap; dy <= mergeGap; dy++) for (let dx = -mergeGap; dx <= mergeGap; dx++) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const k = ny * gw + nx; if (g[k] && lab[k] < 0) { lab[k] = id; st.push(k); }
      }
    }
    boxes.push(box);
  }
  const min = minArea * gw * gh;
  const kept = boxes.filter(b => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) >= min);
  const rowH = img.height / cell / 4;
  kept.sort((a, b) => Math.round(a.y0 / rowH) - Math.round(b.y0 / rowH) || a.x0 - b.x0);
  return kept.map(b => {
    const x = b.x0 * cell, y = b.y0 * cell, w = Math.min(img.width, (b.x1 + 1) * cell) - x, h = Math.min(img.height, (b.y1 + 1) * cell) - y;
    return { rect: { x, y, w, h }, image: trim(crop(img, x, y, w, h)) };
  });
}
