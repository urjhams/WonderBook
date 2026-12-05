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

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/session' && req.method === 'POST') return mintSession(res, url.searchParams.get('model'));
  let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || HIDDEN.test(p)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`And Then… on http://localhost:${PORT}  (live AI: ${process.env.OPENAI_API_KEY ? 'key found' : 'NO KEY'})`));
