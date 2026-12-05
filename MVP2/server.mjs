// And Then… local server: serves the prototype and mints short-lived OpenAI Realtime keys.
// The real API key stays here (read from .env); the browser only ever sees an ephemeral ek_… key.
// Run: node server.mjs   (start.command does this)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 4173);

// tiny .env reader (no dependencies)
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
} catch (_) {}

const MODELS = { full: 'gpt-realtime', mini: 'gpt-realtime-mini' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.md': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const HIDDEN = /(^|\/)\.|\.mjs$|\.command$/;   // never serve .env, dotfiles, the server itself

async function mintSession(res, which) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return send(res, 503, { error: 'No OPENAI_API_KEY in .env' });
  const model = MODELS[which] || MODELS.full;
  try {
    const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 600 },
        session: { type: 'realtime', model, audio: { output: { voice: 'marin' } } } }),
    });
    const d = await r.json();
    if (!r.ok || !d.value) return send(res, 502, { error: d.error?.message || 'OpenAI refused the session' });
    send(res, 200, { value: d.value, model });
  } catch (err) { send(res, 502, { error: String(err.message || err) }); }
}

function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

// ---- Illustrations: review gallery API + runtime lookup (key stays server-side, see illustrations/gen.mjs) ----
const ILL = await import('./illustrations/gen.mjs');
const jobs = new Map();   // id -> { status, asset?, error? }
const body = req => new Promise(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => { try { r(JSON.parse(s || '{}')); } catch { r({}); } }); });
function startJob(item, opts) {
  const id = 'job-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), j = { id, status: 'drawing', name: item.name };
  jobs.set(id, j);
  ILL.generate(item, opts).then(a => Object.assign(j, { status: 'done', asset: a })).catch(e => Object.assign(j, { status: 'error', error: e.message }));
  return j;
}
async function illustrations(req, res, url) {
  const r = url.pathname.slice('/api/illustrations/'.length);
  try {
    if (r === 'state') {
      const c = ILL.config(), L = ILL.ledger(), S = ILL.spec();
      return send(res, 200, { manifest: ILL.manifest(), ledger: { spentUSD: L.spentUSD, requests: L.requests, log: L.log.slice(-40) },
        config: { model: c.model, models: c.models, quality: c.quality, budgetUSD: c.budgetUSD, maxRequests: c.maxRequests },
        tests: S.tests, spec: S.assets.map(a => ({ id: a.id, name: a.name, category: a.category })), sheets: S.sheets });
    }
    if (r === 'status' && req.method === 'POST') { const b = await body(req); return send(res, 200, ILL.setStatus(b.id, b.status)); }
    if (r === 'generate' && req.method === 'POST') {   // review gallery: regenerate a spec item, optionally with another model/quality
      const b = await body(req), S = ILL.spec(), item = S.assets.find(a => a.id === b.specId);
      if (!item) return send(res, 404, { error: 'unknown spec id' });
      if (b.model && !ILL.config().models.includes(b.model)) return send(res, 400, { error: 'model not in config.models' });
      return send(res, 202, startJob(item, { model: b.model, quality: b.quality, force: !!b.force }));
    }
    if (r === 'find' && req.method === 'POST') {       // story engine: approved asset first, else draw a new one in the background
      const b = await body(req), hit = ILL.findAsset(b.text || '');
      if (hit) return send(res, 200, { status: 'found', asset: hit });
      if (!b.generate) return send(res, 200, { status: 'missing' });
      return send(res, 202, startJob(ILL.adhocItem(b.text), {}));
    }
    if (r === 'job') { const j = jobs.get(url.searchParams.get('id')); return j ? send(res, 200, j) : send(res, 404, { error: 'unknown job' }); }
    send(res, 404, { error: 'unknown route' });
  } catch (e) { send(res, 400, { error: e.message }); }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/session' && req.method === 'POST') return mintSession(res, url.searchParams.get('model'));
  if (url.pathname.startsWith('/api/illustrations/')) return illustrations(req, res, url);
  let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || HIDDEN.test(p)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`And Then… on http://localhost:${PORT}  (live AI: ${process.env.OPENAI_API_KEY ? 'key found' : 'NO KEY'})`));
