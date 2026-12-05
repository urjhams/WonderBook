import { readFileSync } from 'node:fs';
const SKETCHES = JSON.parse(readFileSync(new URL('./sketch-index.json', import.meta.url), 'utf8'));
const STOP = new Set('a an the and with of in on at to for from by is are its it his her their very little small tiny big large cute friendly happy soft gentle cosy cozy kind sweet bright shiny warm round simple drawing picture book style childrens children child-friendly cartoon colorful colourful sitting standing looking holding one two some few looking smiling gently softly glowing'.split(' '));
const stem = w => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
const words = s => s.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/).filter(w => w.length > 2 && !STOP.has(w)).map(stem);
// ponytail: keyword overlap scoring; embeddings if the library grows past a few hundred sketches
export function matchSketch({ id = '', image_prompt, slot }) {
  const kinds = slot === 'hero' ? ['hero'] : slot === 'setting' ? ['setting'] : ['object', 'hero'];
  const idW = words(id), pW = words(image_prompt);
  let best = null, bestScore = 0;
  for (const s of SKETCHES) {
    if (!kinds.includes(s.kind)) continue;
    const sw = new Set(words(s.words)), own = new Set(words(s.id));
    let score = 0;
    for (const w of idW) if (own.has(w)) score += 4; else if (sw.has(w)) score += 2;
    pW.forEach((w, i) => { if (own.has(w)) score += i < 4 ? 3 : 2; else if (sw.has(w)) score += 1; });
    if (s.kind !== kinds[0]) score -= 1;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  best ??= SKETCHES.find(s => s.id === (slot === 'setting' ? 'meadow' : slot === 'hero' ? 'monster' : 'sparkle'));
  return { url: best.url, kind: 'svg', match: best.id, score: bestScore };
}
