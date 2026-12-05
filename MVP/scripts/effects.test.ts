// node scripts/effects.test.ts — story text -> ambience effects + hero action.
import assert from 'node:assert/strict';
import { cuesFromText, EFFECTS, ACTIONS } from '../src/create/effects-cues.ts';
const cases: [string, string[], string | null][] = [
  ['It started to rain on the little bunny', ['rain'], null],
  ['She starts walking to school', [], null],
  ['Dino jumped and then fell asleep', [], 'sleep'],
  ['Snowflakes fell and the stars began to twinkle', ['snow', 'stars'], null],
  ['A gentle breeze blew the autumn leaves', ['wind', 'leaves'], null],
  ['At night the fireflies danced and the owl sang a song', ['night', 'fireflies'], 'dance'], // sang is music, not an action
  ['The bear was scared and began to shiver', [], 'tremble'],
  ['Mia gave her puppy a big hug', ['hearts'], 'grow'],
  ['The magic fish blew bubbles and spun around', ['sparkles', 'wind'], 'spin'],
  ['One sunny morning the bird flew over the hill', ['sunshine'], 'fly'],
  ['Nothing happens here.', [], null],
  ['The kitten waved goodbye', [], 'wave'],
];
let n = 0;
for (const [text, effects, action] of cases) {
  const got = cuesFromText(text);
  assert.deepEqual(got.effects, effects, text);
  assert.equal(got.action, action, text);
  n++;
}
assert.equal(EFFECTS.length, 12); assert.equal(ACTIONS.length, 15);
console.log('effects cues ok:', n, 'cases');
