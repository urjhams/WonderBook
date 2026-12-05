// API server. Holds ELEVENLABS_API_KEY; the browser never sees it. Run: npm run server (reads MVP/.env)
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { matchSketch } from './match-only.mjs';

const key = process.env.ELEVENLABS_API_KEY;
const port = process.env.PORT || 8787;
const API = 'https://api.elevenlabs.io';
const CACHE = new URL('./cache/', import.meta.url);
export const STYLE = 'clean black outline drawing for a children\'s picture book, single line weight, simple shapes, no shading, no hatching, no text, plain white background, child-friendly';
const MODELS = ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'];
// IMAGE_MODE=live uses the Image API (Pro plan); default "sketch" picks the closest hand-drawn library sketch.
const IMAGE_MODE = process.env.IMAGE_MODE === 'live' ? 'live' : 'sketch';
const stats = { liveImages: 0, cachedImages: 0, failedImages: 0, agentSeconds: 0, musicTracks: 0 };
const agentId = async () => process.env.STORYTELLER_AGENT_ID
  || JSON.parse(await readFile(new URL('../agent/agent-id.json', import.meta.url), 'utf8').catch(() => '{}')).agent_id;

const sleep = ms => new Promise(r => setTimeout(r, ms));
class HttpError extends Error { constructor(status, body) { super(body?.detail?.message || body?.detail?.code || JSON.stringify(body).slice(0, 300)); this.status = status; this.body = body; } }

async function el(path, init = {}) {
  if (!key) throw new HttpError(503, { detail: { code: 'no_key', message: 'ELEVENLABS_API_KEY missing in MVP/.env' } });
  const r = await fetch(API + path, { ...init, headers: { 'xi-api-key': key, 'content-type': 'application/json', ...init.headers } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw new HttpError(r.status, body);
  return body;
}

const exists = p => access(p).then(() => true, () => false);
const inflight = new Map();

/** Image API: create, poll (>= 2 s apart), download PNG, cache by prompt hash. */
async function draw({ image_prompt, slot, model = MODELS[0], fresh = false }) {
  const aspect_ratio = slot === 'setting' ? '16:9' : '1:1';
  const prompt = STYLE + '. ' + image_prompt;
  const hash = createHash('sha256').update([model, aspect_ratio, prompt].join('|')).digest('hex').slice(0, 20) + (fresh ? '-' + Date.now().toString(36) : '');
  const file = new URL(hash + '.png', CACHE);
  if (!fresh && await exists(file)) { stats.cachedImages++; return { url: '/api/cache/' + hash + '.png', cached: true, ms: 0 }; }
  if (inflight.has(hash)) return inflight.get(hash);
  const job = (async () => {
    const t0 = Date.now();
    const { id } = await el('/v1/flows/image', { method: 'POST', body: JSON.stringify({ model_id: model, prompt, aspect_ratio }) });
    let g;
    for (let wait = 2000; ; wait = Math.min(wait * 1.5, 10000)) { // never faster than every 2 s
      await sleep(wait);
      g = await el('/v1/flows/image/' + id);
      if (g.status === 'completed') break;
      if (g.status === 'failed') throw new HttpError(502, { detail: { code: g.failure_reason, message: g.error_message } });
      if (Date.now() - t0 > 120000) throw new HttpError(504, { detail: { code: 'timeout', message: 'image job ' + id + ' still ' + g.status } });
    }
    const png = Buffer.from(await (await fetch(g.content_url)).arrayBuffer());
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, png);
    stats.liveImages++;
    return { url: '/api/cache/' + hash + '.png', cached: false, ms: Date.now() - t0 };
  })().catch(e => { stats.failedImages++; throw e; }).finally(() => inflight.delete(hash));
  inflight.set(hash, job);
  return job;
}

async function body(req) {
  let s = ''; for await (const c of req) { s += c; if (s.length > 10000) throw new HttpError(413, { detail: { message: 'body too large' } }); }
  return s ? JSON.parse(s) : {};
}

// Rehearsal: the storyteller's lines (text) for the demo seed, plus their audio baked once with TTS in the agent's voice.
// Only synthetic storyteller audio is stored; microphone audio never reaches the server.
const REH = new URL('rehearsal/', CACHE);
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
async function tts(text) {
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 20);
  const mp3 = new URL(hash + '.mp3', REH), al = new URL(hash + '.json', REH);
  if (!(await exists(mp3))) {
    const cfg = JSON.parse(await readFile(new URL('../agent/storyteller.json', import.meta.url), 'utf8'));
    const voice = cfg.agent.conversation_config.tts.voice_id;
    const r = await el('/v1/text-to-speech/' + voice + '/with-timestamps', { method: 'POST', body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }) });
    await mkdir(REH, { recursive: true });
    await writeFile(mp3, Buffer.from(r.audio_base64, 'base64'));
    await writeFile(al, JSON.stringify(r.alignment ?? null));
  }
  return { audio: '/api/cache/rehearsal/' + hash + '.mp3', alignment: JSON.parse(await readFile(al, 'utf8')) };
}

// Text to music: a short instrumental lullaby for the story idea (ElevenLabs Music), cached by prompt hash.
// The idea text goes to ElevenLabs only to compose; what is stored is the generated instrumental, never the child's words.
const MUSIC = new URL('music/', CACHE);
const MUSIC_STYLE = 'Gentle instrumental lullaby for a children\'s bedtime picture book: soft music box, celesta, warm strings and light piano, slow and dreamy, calm. Clean studio recording, clear melody, no ambient noise, no rain, no wind, no vinyl crackle, no hiss, no vocals. Seamless loop. Mood and instruments inspired by this story: ';
async function music(idea) {
  const prompt = MUSIC_STYLE + idea;
  const hash = createHash('sha256').update('music_v2_5|30000|' + prompt).digest('hex').slice(0, 20);
  const file = new URL(hash + '.mp3', MUSIC), url = '/api/cache/music/' + hash + '.mp3';
  if (await exists(file)) return { url, cached: true, ms: 0 };
  if (inflight.has(hash)) return inflight.get(hash);
  const job = (async () => {
    if (!key) throw new HttpError(503, { detail: { code: 'no_key', message: 'ELEVENLABS_API_KEY missing in MVP/.env' } });
    const t0 = Date.now();
    const r = await fetch(API + '/v1/music?output_format=mp3_44100_128', { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt, music_length_ms: 30000, model_id: 'music_v2_5', force_instrumental: true }) });
    if (!r.ok) { const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = { detail: { message: t.slice(0, 300) } }; } throw new HttpError(r.status, b); }
    await mkdir(MUSIC, { recursive: true });
    await writeFile(file, Buffer.from(await r.arrayBuffer()));
    stats.musicTracks++;
    return { url, cached: false, ms: Date.now() - t0 };
  })().finally(() => inflight.delete(hash));
  inflight.set(hash, job);
  return job;
}

const routes = {
  'POST /api/rehearsal': async req => {
    const { seed, beats } = await body(req);
    if (typeof seed !== 'string' || !Array.isArray(beats) || beats.length > 8) throw new HttpError(400, { detail: { message: 'seed + beats[] required' } });
    for (const b of beats) if (b.text) Object.assign(b, await tts(String(b.text).slice(0, 1000)));
    await mkdir(REH, { recursive: true });
    await writeFile(new URL(slug(seed) + '.json', REH), JSON.stringify({ seed, savedAt: new Date().toISOString(), beats }, null, 1));
    return { ok: true, beats: beats.length };
  },
  'GET /api/rehearsal': async req => {
    const seed = new URL(req.url, 'http://x').searchParams.get('seed') || '';
    const f = await readFile(new URL(slug(seed) + '.json', REH), 'utf8').catch(() => null);
    if (!f) throw new HttpError(404, { detail: { message: 'no rehearsal for this seed' } });
    return JSON.parse(f);
  },
  // Typed (text-only) stories: speak each storyteller line in the agent's own voice. Nothing is written to disk.
  'POST /api/say': async req => {
    const { text } = await body(req);
    if (typeof text !== 'string' || !text.trim() || text.length > 1200) throw new HttpError(400, { detail: { message: 'text: 1-1200 chars' } });
    const tts = JSON.parse(await readFile(new URL('../agent/storyteller.json', import.meta.url), 'utf8')).agent.conversation_config.tts;
    const r = await el('/v1/text-to-speech/' + tts.voice_id + '/with-timestamps?output_format=mp3_44100_128', { method: 'POST', body: JSON.stringify({ text: text.trim(), model_id: tts.model_id || 'eleven_v4_turbo' }) });
    return { audio: r.audio_base64 };
  },
  // Read a story: the child says their choice; ElevenLabs Scribe turns it into text. The audio is forwarded, never stored.
  'POST /api/stt': async req => {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 2_000_000) throw new HttpError(413, { detail: { message: 'audio too long' } }); chunks.push(c); }
    if (!n) throw new HttpError(400, { detail: { message: 'no audio' } });
    if (!key) throw new HttpError(503, { detail: { code: 'no_key', message: 'ELEVENLABS_API_KEY missing in MVP/.env' } });
    const f = new FormData();
    f.append('model_id', 'scribe_v2'); f.append('language_code', 'en'); f.append('tag_audio_events', 'false');
    f.append('file', new Blob([Buffer.concat(chunks)], { type: req.headers['content-type'] || 'audio/webm' }), 'choice.webm');
    const r = await fetch(API + '/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: f });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(r.status, d);
    return { text: d.text || '' };
  },
  'POST /api/music': async req => {
    const { idea } = await body(req);
    if (typeof idea !== 'string' || !idea.trim() || idea.length > 400) throw new HttpError(400, { detail: { message: 'idea: 1-400 chars' } });
    return music(idea.trim());
  },
  'GET /api/health': async () => ({ ok: true, elevenlabs: Boolean(key), agent: Boolean(await agentId()), images: IMAGE_MODE }),
  'GET /api/stats': async () => stats,
  'POST /api/stats': async req => { const { agentSeconds = 0 } = await body(req); stats.agentSeconds += Math.max(0, Math.min(3600, +agentSeconds || 0)); return stats; },
  // free: remaining credits, used to price paid runs before/after
  'GET /api/credits': async () => { const s = await el('/v1/user/subscription'); return { tier: s.tier, used: s.character_count, limit: s.character_limit }; },
  'POST /api/draw': async req => {
    const b = await body(req);
    if (typeof b.image_prompt !== 'string' || !b.image_prompt.trim() || b.image_prompt.length > 600) throw new HttpError(400, { detail: { message: 'image_prompt: 1-600 chars' } });
    if (b.model && !MODELS.includes(b.model)) throw new HttpError(400, { detail: { message: 'model must be one of ' + MODELS } });
    if (IMAGE_MODE === 'sketch' && !b.model) { stats.cachedImages++; return { ...matchSketch({ id: String(b.id || ''), image_prompt: b.image_prompt, slot: b.slot }), cached: true, ms: 0 }; }
    return { ...(await draw({ image_prompt: b.image_prompt.trim(), slot: b.slot, model: b.model, fresh: !!b.fresh })), kind: 'png' };
  },
  // WebSocket (text-only sessions)
  'GET /api/signed-url': async () => {
    const id = await agentId();
    if (!id) throw new HttpError(503, { detail: { code: 'no_agent', message: 'run npm run agent:create first' } });
    const { signed_url } = await el('/v1/convai/conversation/get-signed-url?agent_id=' + encodeURIComponent(id));
    return { signed_url };
  },
  // WebRTC (voice sessions)
  'GET /api/token': async () => {
    const id = await agentId();
    if (!id) throw new HttpError(503, { detail: { code: 'no_agent', message: 'run npm run agent:create first' } });
    const { token } = await el('/v1/convai/conversation/token?agent_id=' + encodeURIComponent(id));
    return { token };
  },
};

createServer(async (req, res) => {
  const send = (code, obj) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
  try {
    const m = req.url.match(/^\/api\/cache\/((?:rehearsal\/|music\/)?[a-z0-9-]{20,40}\.(png|mp3))$/);
    if (req.method === 'GET' && m) {
      const png = await readFile(new URL(m[1], CACHE)).catch(() => null);
      if (!png) return send(404, { error: 'not cached' });
      res.setHeader('content-type', m[2] === 'png' ? 'image/png' : 'audio/mpeg'); res.setHeader('cache-control', 'max-age=31536000, immutable');
      return res.end(png);
    }
    const route = routes[req.method + ' ' + req.url.split('?')[0]];
    if (!route) return send(404, { error: 'not found' });
    send(200, await route(req));
  } catch (e) {
    send(e.status || 500, { error: e.message, status: e.status, detail: e.body?.detail ?? null });
  }
}).listen(port, '127.0.0.1', () => console.log('api on :' + port + (key ? '' : ' (no ELEVENLABS_API_KEY: offline only)')));
