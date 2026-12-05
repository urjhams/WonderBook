// Holds the ElevenLabs key; the browser never sees it. Phase 2 (deferred): batch TTS + image generation scripts call ElevenLabs from here.
import { createServer } from 'node:http';

const key = process.env.ELEVENLABS_API_KEY;
const port = process.env.PORT || 8787;

createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/health') return res.end(JSON.stringify({ ok: true, elevenlabs: Boolean(key) }));
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not found' }));
}).listen(port, () => console.log('api on :' + port + (key ? '' : ' (no ELEVENLABS_API_KEY: sample mode only)')));
