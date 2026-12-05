// node scripts/match.test.mjs — the sketch matcher picks sensible library sketches for real agent requests
import assert from 'node:assert/strict';
process.env.ELEVENLABS_API_KEY ||= '';
const { matchSketch } = await import('../server/match-only.mjs');
const cases = [
  [{ id: 'hero', image_prompt: 'A tiny, friendly green dinosaur with big soft eyes, looking a little shy', slot: 'hero' }, 'dinosaur'],
  [{ id: 'setting', image_prompt: 'A green valley at dusk with soft pink sky, rolling hills, tall ferns', slot: 'setting' }, 'meadow'],
  [{ id: 'lantern', image_prompt: 'A small brass lantern with a round glass window, resting on green moss', slot: 'left' }, 'lantern'],
  [{ id: 'helper-owl', image_prompt: 'A wise, friendly owl with big round eyes perched on a tree branch', slot: 'right' }, 'owl'],
  [{ id: 'firefly-friend', image_prompt: 'A cheerful little firefly with a bright glowing yellow tail, hovering above a mossy log', slot: 'sky' }, 'firefly'],
  [{ id: 'music-radio', image_prompt: 'Cheerful little round blue radio with a big dial and musical notes floating out of it', slot: 'right' }, 'music'],
  [{ id: 'teddy-friend', image_prompt: 'Soft brown teddy bear with a red bow tie, smiling and holding out a paw', slot: 'left' }, 'teddy'],
  [{ id: 'hero', image_prompt: 'Friendly small round silver robot with blue glowing eyes, antenna on head', slot: 'hero' }, 'robot'],
  [{ id: 'setting', image_prompt: 'Bright round room with a shiny wooden dance floor, colorful paper lanterns', slot: 'setting' }, 'bedroom-night'],
];
let bad = 0;
for (const [input, want] of cases) { const got = matchSketch(input).match; if (got !== want) { bad++; console.log('MISS', input.id, '->', got, 'want', want); } else console.log('ok  ', input.id, '->', got); }
assert.ok(bad <= 1, bad + ' misses');
