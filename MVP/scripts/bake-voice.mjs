// Bakes the "Read a story" narration with ElevenLabs TTS (with timestamps) into public/voice/.
// Static files: the demo plays them offline; narrate.ts falls back to the browser voice for any line not baked.
// Usage: npm run voice:bake   (PAID: about 4k characters of TTS; lines already baked are skipped)
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY missing (MVP/.env)');
const MODEL = 'eleven_v4';
const VOICES = {
  narrator: { id: 'JBFqnCBsd6RMkjVDRZzb', settings: { stability: 0.55, similarity_boost: 0.8, style: 0.25, speed: 0.95 } }, // George, warm storyteller (same as the Create agent)
  dimi: { id: 'fBD19tfE58bkETeiwUoC', settings: { stability: 0.45, similarity_boost: 0.8, style: 0.4, speed: 1.0 } },      // Little Dude, cartoon kid
};
const OUT = new URL('../public/voice/', import.meta.url);
const story = JSON.parse(await readFile(new URL('../src/story.json', import.meta.url), 'utf8'));

const lines = [];
for (const s of story.scenes) {
  lines.push(['narrator', s.narration], ['dimi', s.question], ['narrator', s.outcome]);
  for (const o of s.options) lines.push(['dimi', o.reaction], ['narrator', o.recap]);
}
lines.push(['narrator', story.ending.line], ['narrator', story.ending.theEnd]);

const manifestFile = new URL('manifest.json', OUT);
await mkdir(OUT, { recursive: true });
const manifest = JSON.parse(await readFile(manifestFile, 'utf8').catch(() => '{}'));
const exists = p => access(p).then(() => true, () => false);

/** word start times (ms) from character alignment: one entry per whitespace-separated word */
function wordStarts(text, al) {
  const out = []; const re = /\S+/g; let m;
  while ((m = re.exec(text))) out.push(Math.round((al.character_start_times_seconds[m.index] ?? 0) * 1000));
  return out;
}

let chars = 0;
async function bake([speaker, text]) {
  const k = speaker + '|' + text;
  const v = VOICES[speaker];
  const file = createHash('sha256').update([MODEL, v.id, JSON.stringify(v.settings), text].join('|')).digest('hex').slice(0, 16) + '.mp3';
  if (manifest[k]?.file === file && await exists(new URL(file, OUT))) return;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${v.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: v.settings }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(d).slice(0, 300));
  await writeFile(new URL(file, OUT), Buffer.from(d.audio_base64, 'base64'));
  const al = d.alignment;
  manifest[k] = { file, words: wordStarts(text, al), ms: Math.round((al.character_end_times_seconds.at(-1) ?? 0) * 1000) };
  chars += text.length;
  console.log(speaker.padEnd(8), text.slice(0, 60));
}

const queue = [...new Map(lines.map(l => [l.join('|'), l])).values()];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await bake(queue.shift()); }));
await writeFile(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
console.log(`done: ${Object.keys(manifest).length} lines in manifest, ${chars} new characters`);
