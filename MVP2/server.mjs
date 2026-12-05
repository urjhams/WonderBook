// And Then… local server: serves the prototype and mints short-lived OpenAI Realtime keys
// and ElevenLabs Agent signed URLs. The real API keys stay here (read from .env); the browser only
// ever sees an ephemeral ek_… key or a signed wss:// URL.
// Run: node server.mjs   (start.command does this)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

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

/* ---------------------------------------------------------------- ElevenLabs Agent (?director=elevenlabs)
   The page posts its prompt + tool list (single source of truth stays in index.html). We create one agent
   per mode, update it when the spec changes (hash cached in .el-agents.json), and return a signed URL. */
const EL_VOICES = {
  timmy: 'fBD19tfE58bkETeiwUoC',     // "Little Dude II - Cartoon Character"
  narrator: 'JBFqnCBsd6RMkjVDRZzb',  // "George - Warm, Captivating Storyteller"
  friend: 'XjGYkUkzth8BPs29fmcV',    // "Teddy Twinkle - Cute Cartoon"
};
const EL_CACHE = path.join(ROOT, '.el-agents.json');

async function el(pathname, opts = {}) {
  const r = await fetch('https://api.elevenlabs.io' + pathname, { ...opts,
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${JSON.stringify(d.detail || d).slice(0, 400)}`);
  return d;
}

function elTool(t) {
  const props = t.parameters?.properties || {};
  const o = { type: 'client', name: t.name, description: t.description, expects_response: true, response_timeout_secs: 10 };
  if (Object.keys(props).length) o.parameters = { type: 'object', required: t.parameters.required || [],
    properties: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, { ...v, description: v.description || k.replace(/_/g, ' ') }])) };
  return o;
}

function elAgentConfig(spec) {
  const free = spec.mode === 'free';
  return {
    name: `wonderbook-${spec.mode}`, tags: ['wonderbook', 'prototype'],
    conversation_config: {
      agent: { language: 'en',
        first_message: free ? 'Once upon a time… what happens in our story? You tell me!' : "Hello! I'm Timmy. I need to get to school today. Will you tell my story?",
        prompt: { prompt: spec.prompt, tools: spec.tools.map(elTool) } },
      tts: { model_id: 'eleven_v4_turbo', voice_id: free ? EL_VOICES.narrator : EL_VOICES.timmy, agent_output_audio_format: 'pcm_16000',
        supported_voices: [
          ...(free ? [] : [{ label: 'Narrator', voice_id: EL_VOICES.narrator, description: 'calm storyteller who describes what happens' }]),
          { label: 'Friend', voice_id: EL_VOICES.friend, description: 'any friend or creature the child invented' }] },
      asr: { user_input_audio_format: 'pcm_16000' },
      turn: { turn_eagerness: 'patient', turn_timeout: 15 },   // children pause mid-sentence and think before answering
      conversation: { max_duration_seconds: 300,
        client_events: ['audio', 'interruption', 'agent_response', 'agent_response_correction', 'user_transcript', 'client_tool_call', 'ping'] },
    },
    platform_settings: { auth: { enable_auth: true } },   // signed URL only
  };
}

const readBody = req => new Promise((res, rej) => { let b = ''; req.on('data', c => { b += c; if (b.length > 300000) { rej(new Error('too large')); req.destroy(); } }); req.on('end', () => res(b)); });

async function elSession(req, res) {
  if (!process.env.ELEVENLABS_API_KEY) return send(res, 503, { error: 'No ELEVENLABS_API_KEY in .env' });
  try {
    const spec = JSON.parse(await readBody(req));
    if (!['adventure', 'free'].includes(spec.mode) || typeof spec.prompt !== 'string' || !Array.isArray(spec.tools)) return send(res, 400, { error: 'bad spec' });
    const cfg = elAgentConfig(spec), hash = createHash('sha256').update(JSON.stringify(cfg)).digest('hex').slice(0, 16);
    let cache = {}; try { cache = JSON.parse(fs.readFileSync(EL_CACHE, 'utf8')); } catch (_) {}
    let c = cache[spec.mode];
    if (!c) { const d = await el('/v1/convai/agents/create', { method: 'POST', body: JSON.stringify(cfg) }); c = { agent_id: d.agent_id, hash }; console.log('[el] created agent', spec.mode, c.agent_id); }
    else if (c.hash !== hash) { await el('/v1/convai/agents/' + c.agent_id, { method: 'PATCH', body: JSON.stringify(cfg) }); c.hash = hash; console.log('[el] updated agent', spec.mode, c.agent_id); }
    cache[spec.mode] = c; fs.writeFileSync(EL_CACHE, JSON.stringify(cache, null, 2));
    const s = await el('/v1/convai/conversation/get-signed-url?agent_id=' + c.agent_id);
    send(res, 200, { signed_url: s.signed_url, agent_id: c.agent_id, voice: 'eleven_v4_turbo' });
  } catch (err) { console.warn('[el]', err.message); send(res, 502, { error: String(err.message || err) }); }
}

function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/session' && req.method === 'POST') return mintSession(res, url.searchParams.get('model'));
  if (url.pathname === '/el-session' && req.method === 'POST') return elSession(req, res);
  let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || HIDDEN.test(p)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`And Then… on http://localhost:${PORT}  (OpenAI: ${process.env.OPENAI_API_KEY ? 'key found' : 'NO KEY'} · ElevenLabs: ${process.env.ELEVENLABS_API_KEY ? 'key found' : 'NO KEY'})`));
