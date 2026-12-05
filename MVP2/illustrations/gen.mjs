// And Then… illustration generator. Library (imported by ../server.mjs) + CLI.
//
//   node illustrations/gen.mjs test                 5 test assets (bridge, apple tree, cloud, bird, rocket)
//   node illustrations/gen.mjs one <id> [--model gpt-image-2.6-sunburst] [--quality low|medium|high] [--force]
//   node illustrations/gen.mjs sheet <sheet-id>     one image with several assets, split into separate files
//   node illustrations/gen.mjs prompt <id>          print the prompt, no request
//   node illustrations/gen.mjs status               budget, requests, manifest counts
//
// Every request sends the ORIGINAL reference (reference/sevde-bear-reference.jpg) + master style + subject.
// Budget, request cap, duplicate guard and a single retry on 429/5xx are enforced here, not by the caller.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decode, encode, validate, trim, splitSheet } from './lib/png.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const P = f => path.join(DIR, f);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.writeFileSync(P(f) + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(P(f) + '.tmp', P(f)); };

// .env (same tiny reader as server.mjs) so the CLI works on its own.
try {
  for (const line of fs.readFileSync(path.join(DIR, '..', '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
} catch {}

export const config = () => readJSON('config.json', {});
export const spec = () => readJSON('assets.spec.json', { assets: [], sheets: [] });
export const manifest = () => readJSON('manifest.json', { assets: [] });
export const ledger = () => readJSON('ledger.json', { spentUSD: 0, requests: 0, log: [] });

const REFERENCE = 'reference/sevde-bear-reference.jpg';
const MASTER = () => fs.readFileSync(P('style/master-style.md'), 'utf8').split('---PROMPT---')[1].trim();

const FRAME = {
  object: 'OUTPUT: exactly one isolated drawing of the subject, centred, with generous empty margin on every side; nothing may touch or be cut off by the image edge. Fully transparent background. No ground line, no scenery, no shadow under it unless the subject itself is ground (a path, a river). Keep white areas inside the drawing filled solid white.',
  character: 'OUTPUT: exactly one isolated character, full body from ears to feet, centred, with generous empty margin on every side; nothing may touch or be cut off by the image edge. Fully transparent background. No ground, no shadow, no scenery. Keep white areas (fur, belly) filled solid white.',
  background: 'OUTPUT: a full-bleed landscape storybook background, edge to edge. A few simple flat layers that a 2D storybook can animate over. Leave clear empty space in the lower middle for characters and objects. No characters, no animals, no people.',
  sheet: 'OUTPUT: an asset sheet on a fully transparent background: a {cols} by {rows} grid of separate drawings, one per cell, in this order left to right, top to bottom: {items}. Each drawing sits alone in its own cell with wide empty space around it; drawings never touch or overlap each other. Same scale and line weight for all. No labels, no grid lines, no frames.',
};

export function buildPrompt(item) {
  const frame = item.kind === 'sheet'
    ? FRAME.sheet.replace('{cols}', item.grid[0]).replace('{rows}', item.grid[1]).replace('{items}', item.subjects.map((s, i) => `(${i + 1}) ${s}`).join('; '))
    : FRAME[item.kind] || FRAME.object;
  return `${MASTER()}\n\nSUBJECT: ${item.kind === 'sheet' ? 'a sheet of related small assets' : item.description}.\n\n${frame}`;
}

function costOf(usage, cfg) {
  if (!usage) return null;
  const p = cfg.pricingPer1M, inD = usage.input_tokens_details || {};
  const textIn = inD.text_tokens ?? 0, imgIn = inD.image_tokens ?? Math.max(0, (usage.input_tokens || 0) - textIn);
  // Output priced at the image-output rate (conservative: output text tokens, if any, are cheaper).
  return +((textIn * p.textInput + imgIn * p.imageInput + (usage.output_tokens || 0) * p.imageOutput) / 1e6).toFixed(4);
}

// ---- budget, request cap, duplicate guard, concurrency ----
const inflight = new Map();     // dedupe key -> promise
let reserved = 0, running = 0; const waiting = [];
const slot = () => new Promise(r => { const go = () => { running++; r(); }; running < (config().concurrency || 2) ? go() : waiting.push(go); });
const free = () => { running--; waiting.shift()?.(); };

function guard(quality) {
  const cfg = config(), L = ledger(), est = cfg.reserveUSD?.[quality] ?? 0.3;
  if (L.requests + inflight.size >= cfg.maxRequests) throw new Error(`request cap reached (${L.requests}/${cfg.maxRequests}); raise maxRequests in config.json`);
  if (L.spentUSD + reserved + est > cfg.budgetUSD) throw new Error(`budget: $${L.spentUSD.toFixed(2)} spent + $${(reserved + est).toFixed(2)} pending would pass $${cfg.budgetUSD}`);
  reserved += est; return est;
}

// Org limit seen 5 Dec 2026: 20 input images per minute → space request starts ≥ 3.1 s apart.
let nextStart = 0;
const pace = async () => { const now = Date.now(), at = Math.max(now, nextStart); nextStart = at + 3100; if (at > now) await new Promise(r => setTimeout(r, at - now)); };

async function callEdits({ prompt, model, quality, size, background }) {
  const key = process.env.OPENAI_API_KEY; if (!key) throw new Error('No OPENAI_API_KEY in .env');
  const form = () => {
    const f = new FormData();
    f.append('image[]', new Blob([fs.readFileSync(P(REFERENCE))], { type: 'image/jpeg' }), path.basename(REFERENCE));
    f.append('model', model); f.append('prompt', prompt); f.append('size', size); f.append('quality', quality);
    f.append('background', background); f.append('output_format', 'png'); f.append('n', '1');
    return f;
  };
  for (let attempt = 1; ; attempt++) {
    await pace();
    const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form(), signal: AbortSignal.timeout((config().timeoutSeconds || 240) * 1000) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) return d;
    const retryable = r.status === 429 && d.error?.code !== 'insufficient_quota' || r.status >= 500;
    if (attempt === 1 && retryable) { await new Promise(s => setTimeout(s, (+r.headers.get('retry-after') || 5) * 1000)); continue; }   // one retry only
    throw new Error(`OpenAI ${r.status}: ${d.error?.message || 'request failed'}`);
  }
}

// Generate one spec item (or a sheet). Returns the manifest entry (or entries for a sheet).
export function generate(item, opts = {}) {
  const cfg = config();
  const model = opts.model || item.model || cfg.model, quality = opts.quality || item.quality || cfg.quality;
  const size = item.size || cfg.size, background = item.background || 'transparent';
  const prompt = buildPrompt(item);
  const key = crypto.createHash('sha1').update([model, quality, size, background, prompt].join('|')).digest('hex').slice(0, 12);
  if (inflight.has(key)) return inflight.get(key);
  if (!opts.force) { const hit = manifest().assets.find(a => a.genKey === key); if (hit) return Promise.resolve({ ...hit, cached: true }); }
  const est = guard(quality);
  const job = (async () => {
    await slot(); const t0 = Date.now(); let res, err;
    try { res = await callEdits({ prompt, model, quality, size, background }); } catch (e) { err = e; }
    const ms = Date.now() - t0; free(); reserved -= est;
    const L = ledger(), usage = res?.usage || null, cost = costOf(usage, cfg);
    L.requests++; L.spentUSD = +(L.spentUSD + (cost ?? (err ? 0 : est))).toFixed(4);
    L.log.push({ at: new Date().toISOString(), id: item.id, model, quality, size, ms, usage, costUSD: cost, error: err?.message });
    writeJSON('ledger.json', L);
    if (err) throw err;
    const raw = Buffer.from(res.data[0].b64_json, 'base64'), stamp = `${item.id}--${model.replace('gpt-image-', '')}--${quality}--${key.slice(0, 6)}`;
    fs.mkdirSync(P('raw'), { recursive: true }); fs.writeFileSync(P(`raw/${stamp}.png`), raw);
    const gen = { model, quality, size, background, latencyMs: ms, inputTokens: usage?.input_tokens, inputTokensDetails: usage?.input_tokens_details, outputTokens: usage?.output_tokens, costUSD: cost, genKey: key, createdAt: new Date().toISOString() };
    const img = decode(raw);
    if (item.kind === 'sheet') return saveSheet(item, img, gen, stamp);
    return saveAsset(item, img, gen, stamp);
  })().finally(() => inflight.delete(key));
  inflight.set(key, job); job.catch(() => {});
  return job;
}

function saveAsset(item, img, gen, stamp, extra = {}) {
  const isBg = item.kind === 'background';
  const check = validate(img, { needTransparent: !isBg });
  const out = isBg ? img : trim(img, 16);
  const file = `assets/${stamp}.png`; fs.mkdirSync(P('assets'), { recursive: true }); fs.writeFileSync(P(file), encode(out));
  const entry = {
    id: stamp, specId: item.id, name: item.name, category: item.category, kind: item.kind, description: item.description, tags: item.tags,
    file: `illustrations/${file}`, raw: `illustrations/raw/${stamp}.png`, width: out.width, height: out.height,
    anchor: item.anchor === 'center' ? { x: 0.5, y: 0.5 } : { x: 0.5, y: 1 }, scale: item.scale,
    model: gen.model, quality: gen.quality, latencyMs: gen.latencyMs, inputTokens: gen.inputTokens, outputTokens: gen.outputTokens, costUSD: gen.costUSD,
    validation: check, status: 'pending', genKey: gen.genKey, createdAt: gen.createdAt, ...extra,
  };
  const M = manifest(); M.assets = M.assets.filter(a => a.id !== entry.id); M.assets.push(entry); writeJSON('manifest.json', M);
  return entry;
}

function saveSheet(sheet, img, gen, stamp) {
  const parts = splitSheet(img), byId = Object.fromEntries(spec().assets.map(a => [a.id, a]));
  const issues = parts.length === sheet.items.length ? [] : [`expected ${sheet.items.length} drawings, found ${parts.length}: check the sheet and assign by hand`];
  const share = gen.costUSD == null ? null : +(gen.costUSD / Math.max(1, parts.length)).toFixed(4);
  return parts.map((p, i) => {
    const item = byId[sheet.items[i]] || { id: `${sheet.id}-${i + 1}`, name: `${sheet.name} ${i + 1}`, category: 'unsorted', kind: 'object', tags: [], anchor: 'center', scale: 1 };
    const e = saveAsset(item, p.image, { ...gen, costUSD: share, genKey: `${gen.genKey}#${i}` }, `${item.id}--sheet-${stamp.split('--').slice(1).join('--')}`, { fromSheet: sheet.id, sheetRect: p.rect });
    if (issues.length) { e.validation.issues.push(...issues); e.validation.ok = false; const M = manifest(); M.assets = M.assets.map(a => a.id === e.id ? e : a); writeJSON('manifest.json', M); }
    return e;
  });
}

export function setStatus(id, status) {
  if (!['pending', 'approved', 'rejected'].includes(status)) throw new Error('bad status');
  const M = manifest(), a = M.assets.find(x => x.id === id); if (!a) throw new Error('unknown asset');
  a.status = status; a.reviewedAt = new Date().toISOString(); writeJSON('manifest.json', M); return a;
}

// Runtime lookup: approved assets only, scored on tag/name overlap with the child's words.
const STOP = new Set('a an the and then to of in on at with is it its my his her he she they we i you there some big little small very'.split(' '));
const words = s => String(s).toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(w => w.replace(/'s$/, '').replace(/(?<=..)s$/, ''));
export function findAsset(text) {
  const q = words(text); if (!q.length) return null;
  let best = null;
  for (const a of manifest().assets.filter(x => x.status === 'approved')) {
    const tags = new Set([...a.tags, a.name].flatMap(words));
    const name = words(a.name), score = q.filter(w => tags.has(w)).length + (name.every(w => q.includes(w)) ? 2 : 0);
    if (score > (best?.score || 0)) best = { asset: a, score };
  }
  return best && best.score >= 2 ? best.asset : null;
}

// New subject at runtime: a minimal spec item from free text (style anchor stays the original reference).
export function adhocItem(text) {
  const clean = String(text).replace(/[^\p{L}\p{N}\s,'-]/gu, '').trim().slice(0, 120);
  return { id: 'adhoc-' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40), name: clean, category: 'adhoc', kind: 'object', description: clean, tags: words(clean), anchor: 'bottom', scale: 0.8, quality: 'low' };
}

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const flag = n => { const i = rest.indexOf('--' + n); return i < 0 ? undefined : rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : true; };
  const S = spec(), byId = id => S.assets.find(a => a.id === id) || (() => { throw new Error('no spec item ' + id); })();
  const show = e => console.log(`${e.cached ? 'cached ' : ''}${e.specId.padEnd(16)} ${e.model.padEnd(22)} ${e.quality.padEnd(6)} ${String((e.latencyMs / 1000).toFixed(1)).padStart(5)}s  in ${e.inputTokens} out ${e.outputTokens}  $${e.costUSD}  ${e.width}x${e.height}  ${e.validation.ok ? 'ok' : 'CHECK: ' + e.validation.issues.join('; ')}`);
  const status = () => { const L = ledger(), c = config(), M = manifest(); console.log(`spent $${L.spentUSD.toFixed(4)} of $${c.budgetUSD} · ${L.requests}/${c.maxRequests} requests · manifest ${M.assets.length} (${M.assets.filter(a => a.status === 'approved').length} approved)`); };
  const opts = { model: flag('model'), quality: flag('quality'), force: !!flag('force') };
  try {
    if (cmd === 'test') {
      const items = S.tests.map(byId);
      const res = await Promise.allSettled(items.map(i => generate(i, opts)));
      res.forEach((r, i) => r.status === 'fulfilled' ? show(r.value) : console.log(`${items[i].id.padEnd(16)} FAILED: ${r.reason.message}`));
    } else if (cmd === 'all') {
      // Everything in the spec that has no asset yet. Small worker pool so the budget reserve only covers in-flight calls.
      const have = new Set(manifest().assets.map(a => a.specId));
      const queue = S.assets.filter(a => !have.has(a.id) && (!arg || arg.startsWith('--') || a.category === arg));
      console.log(`${queue.length} to draw`); let stop = null, done = 0;
      const worker = async () => { while (queue.length && !stop) { const it = queue.shift();
        try { show(await generate(it, opts)); } catch (e) { console.log(`${it.id.padEnd(16)} FAILED: ${e.message}`); if (/budget|cap|quota|billing|401|403/i.test(e.message)) stop = e.message; }
        if (++done % 10 === 0) status(); } };
      await Promise.all(Array.from({ length: config().concurrency || 2 }, worker));
      if (stop) console.log('STOPPED: ' + stop + ` (${queue.length} left)`);
    } else if (cmd === 'one') show(await generate(byId(arg), opts));
    else if (cmd === 'sheet') {
      const sh = S.sheets.find(s => s.id === arg); if (!sh) throw new Error('no sheet ' + arg);
      const subjects = sh.items.map(id => byId(id).description);
      (await generate({ ...sh, kind: 'sheet', subjects, quality: opts.quality || 'medium' }, opts)).forEach(show);
    } else if (cmd === 'prompt') console.log(buildPrompt(byId(arg)));
    else if (cmd !== 'status') { console.log('usage: test | one <id> | sheet <id> | prompt <id> | status'); process.exit(1); }
    status();
  } catch (e) { console.error('Error:', e.message); status(); process.exit(1); }
}
