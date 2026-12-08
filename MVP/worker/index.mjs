// Cloudflare Worker for the workers.dev demo: serves the Vite build (dist/) and the /api routes of server/index.mjs.
// ELEVENLABS_API_KEY and STORYTELLER_AGENT_ID are Worker secrets; the browser never sees them.
// Differences from the Node server: sketch images only (no Image API), generated music and rehearsals live in the
// Workers Cache API instead of server/cache/, stats are per isolate.
import SKETCHES from '../server/sketch-index.json';
import STORYTELLER from '../agent/storyteller.json';
import AGENT from '../agent/agent-id.json';

const API = 'https://api.elevenlabs.io';
const CACHE_HOST = 'https://cache.wunderbuch.internal/';
const stats = { liveImages: 0, cachedImages: 0, failedImages: 0, agentSeconds: 0, musicTracks: 0 };
const TTS = STORYTELLER.agent.conversation_config.tts;
const MUSIC_STYLE = "Gentle instrumental lullaby for a children's bedtime picture book: soft music box, celesta, warm strings and light piano, slow and dreamy, calm. Clean studio recording, clear melody, no ambient noise, no rain, no wind, no vinyl crackle, no hiss, no vocals. Seamless loop. Mood and instruments inspired by this story: ";

class HttpError extends Error { constructor(status, body) { super(body?.detail?.message || body?.detail?.code || JSON.stringify(body).slice(0, 300)); this.status = status; this.body = body; } }
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function el(env, path, init = {}) {
  if (!env.ELEVENLABS_API_KEY) throw new HttpError(503, { detail: { code: 'no_key', message: 'ELEVENLABS_API_KEY not set' } });
  const r = await fetch(API + path, { ...init, headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json', ...init.headers } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw new HttpError(r.status, body);
  return body;
}
async function body(req) {
  const s = await req.text();
  if (s.length > 20000) throw new HttpError(413, { detail: { message: 'body too large' } });
  return s ? JSON.parse(s) : {};
}
const agentId = env => env.STORYTELLER_AGENT_ID || AGENT.agent_id;

// --- sketch matcher (same as server/match-only.mjs)
const STOP = new Set('a an the and with of in on at to for from by is are its it his her their very little small tiny big large cute friendly happy soft gentle cosy cozy kind sweet bright shiny warm round simple drawing picture book style childrens children child-friendly cartoon colorful colourful sitting standing looking holding one two some few looking smiling gently softly glowing'.split(' '));
const stem = w => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
const words = s => s.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/).filter(w => w.length > 2 && !STOP.has(w)).map(stem);
function matchSketch({ id = '', image_prompt, slot }) {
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

// --- cache (Workers Cache API): generated music and rehearsals
const cacheGet = path => caches.default.match(CACHE_HOST + path);
const cachePut = (path, data, type) => caches.default.put(CACHE_HOST + path, new Response(data, { headers: { 'content-type': type, 'cache-control': 'public, max-age=2592000' } }));

async function tts(env, text) {
  const r = await el(env, `/v1/text-to-speech/${TTS.voice_id}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', body: JSON.stringify({ text, model_id: TTS.model_id || 'eleven_v4_turbo' }) });
  return r;
}

const routes = {
  'GET /api/health': async (req, env) => ({ ok: true, elevenlabs: Boolean(env.ELEVENLABS_API_KEY), agent: Boolean(agentId(env)), images: 'sketch' }),
  'GET /api/stats': async () => stats,
  'POST /api/stats': async req => { const { agentSeconds = 0 } = await body(req); stats.agentSeconds += Math.max(0, Math.min(3600, +agentSeconds || 0)); return stats; },
  'POST /api/draw': async req => {
    const b = await body(req);
    if (typeof b.image_prompt !== 'string' || !b.image_prompt.trim() || b.image_prompt.length > 600) throw new HttpError(400, { detail: { message: 'image_prompt: 1-600 chars' } });
    stats.cachedImages++;
    return { ...matchSketch({ id: String(b.id || ''), image_prompt: b.image_prompt, slot: b.slot }), cached: true, ms: 0 };
  },
  'GET /api/signed-url': async (req, env) => ({ signed_url: (await el(env, '/v1/convai/conversation/get-signed-url?agent_id=' + encodeURIComponent(agentId(env)))).signed_url }),
  'GET /api/token': async (req, env) => ({ token: (await el(env, '/v1/convai/conversation/token?agent_id=' + encodeURIComponent(agentId(env)))).token }),
  'POST /api/say': async (req, env) => {
    const { text } = await body(req);
    if (typeof text !== 'string' || !text.trim() || text.length > 1200) throw new HttpError(400, { detail: { message: 'text: 1-1200 chars' } });
    return { audio: (await tts(env, text.trim())).audio_base64 };
  },
  // Read a story: spoken choice → text with ElevenLabs Scribe. The audio is forwarded, never stored.
  'POST /api/stt': async (req, env) => {
    const audio = await req.arrayBuffer();
    if (!audio.byteLength) throw new HttpError(400, { detail: { message: 'no audio' } });
    if (audio.byteLength > 2_000_000) throw new HttpError(413, { detail: { message: 'audio too long' } });
    const f = new FormData();
    f.append('model_id', 'scribe_v2'); f.append('language_code', 'en'); f.append('tag_audio_events', 'false');
    f.append('file', new Blob([audio], { type: req.headers.get('content-type') || 'audio/webm' }), 'choice.webm');
    const r = await fetch(API + '/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY }, body: f });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(r.status, d);
    return { text: d.text || '' };
  },
  'POST /api/music': async (req, env) => {
    const { idea } = await body(req);
    if (typeof idea !== 'string' || !idea.trim() || idea.length > 400) throw new HttpError(400, { detail: { message: 'idea: 1-400 chars' } });
    const prompt = MUSIC_STYLE + idea.trim();
    const hash = await sha('music_v2_5|30000|' + prompt), path = 'music/' + hash + '.mp3', url = '/api/cache/' + path;
    if (await cacheGet(path)) return { url, cached: true, ms: 0 };
    const t0 = Date.now();
    const r = await fetch(API + '/v1/music?output_format=mp3_44100_128', { method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt, music_length_ms: 30000, model_id: 'music_v2_5', force_instrumental: true }) });
    if (!r.ok) throw new HttpError(r.status, { detail: { message: (await r.text()).slice(0, 300) } });
    await cachePut(path, await r.arrayBuffer(), 'audio/mpeg');
    stats.musicTracks++;
    return { url, cached: false, ms: Date.now() - t0 };
  },
  'POST /api/rehearsal': async (req, env) => {
    const { seed, beats } = await body(req);
    if (typeof seed !== 'string' || !Array.isArray(beats) || beats.length > 8) throw new HttpError(400, { detail: { message: 'seed + beats[] required' } });
    for (const b of beats) if (b.text) {
      const text = String(b.text).slice(0, 1000), hash = await sha(text), path = 'rehearsal/' + hash + '.mp3';
      if (!(await cacheGet(path))) { const r = await tts(env, text); await cachePut(path, Uint8Array.from(atob(r.audio_base64), c => c.charCodeAt(0)), 'audio/mpeg'); }
      b.audio = '/api/cache/' + path;
    }
    await cachePut('rehearsal/' + slug(seed) + '.json', JSON.stringify({ seed, savedAt: new Date().toISOString(), beats }), 'application/json');
    return { ok: true, beats: beats.length };
  },
  'GET /api/rehearsal': async req => {
    const seed = new URL(req.url).searchParams.get('seed') || '';
    const r = await cacheGet('rehearsal/' + slug(seed) + '.json');
    if (!r) throw new HttpError(404, { detail: { message: 'no rehearsal for this seed' } });
    return r.json();
  },
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      const m = url.pathname.match(/^\/api\/cache\/((?:rehearsal|music)\/[a-z0-9-]{20,40}\.mp3)$/);
      if (req.method === 'GET' && m) return (await cacheGet(m[1])) ?? json({ error: 'not cached' }, 404);
      const route = routes[req.method + ' ' + url.pathname];
      if (!route) return json({ error: 'not found' }, 404);
      return json(await route(req, env));
    } catch (e) {
      return json({ error: e.message, status: e.status, detail: e.body?.detail ?? null }, e.status || 500);
    }
  },
};
