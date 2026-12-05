// The seed picture sets the drawing style of the whole book: its line weight and wobble are measured
// and applied to every library sketch (CSS variables + an SVG wobble filter), so the book matches the seed.
export type BookStyle = { name: 'pencil' | 'crayon' | 'felt-tip'; width: number };
export const PENCIL: BookStyle = { name: 'pencil', width: 3.5 };

/** Measure stroke weight (in 400-unit art space) and wobble (bends per 100 px) of a traced SVG. */
export function measure(svg: string) {
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const side = vb ? Math.max(+vb[1], +vb[2]) : 400;
  const sw = +(svg.match(/class="ink"[^>]*stroke-width="([\d.]+)"/)?.[1] ?? 3.5);
  let len = 0, bends = 0;
  for (const [, d] of svg.matchAll(/<path d="([^"]+)"/g)) {
    const n = d.match(/-?[\d.]+/g)?.map(Number) ?? [];
    for (let i = 2; i + 1 < n.length; i += 2) len += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1]);
    bends += (d.match(/Q/g) ?? []).length;
  }
  return { width: (sw * 400) / side, wobble: len ? (bends * 100) / len : 0 };
}

export function styleOf(svg: string): BookStyle {
  const { width } = measure(svg);
  // ponytail: stroke-weight thresholds tuned on the crayon (3.5) and felt-tip (2.3) demo seeds; wobble did not separate them.
  // Add a learned classifier if more styles are added.
  if (width >= 3) return { name: 'crayon', width: Math.min(9, width * 2) };
  if (width <= 2.6) return { name: 'felt-tip', width: Math.max(1.8, width) };
  return PENCIL;
}

/** Mostly white paper with dark lines = a drawing; otherwise a photo. */
export async function isDrawing(url: string) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, 96, 96);
  const px = g.getImageData(0, 0, 96, 96).data;
  let white = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i] > 215 && px[i + 1] > 215 && px[i + 2] > 205) white++;
  return white / (96 * 96) > 0.5;
}
