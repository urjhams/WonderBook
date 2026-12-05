// Pure (no JSX / CSS) so node can run scripts/effects.test.ts directly.
export type Effect = 'rain' | 'snow' | 'stars' | 'wind' | 'sparkles' | 'fireflies' | 'leaves' | 'bubbles' | 'sunshine' | 'hearts' | 'night' | 'music';
export type Action = 'hop' | 'bounce' | 'wiggle' | 'shake' | 'tremble' | 'spin' | 'float' | 'fly' | 'dance' | 'sleep' | 'nod' | 'wave' | 'grow' | 'shrink' | 'tap';

export const EFFECTS: Effect[] = ['rain', 'snow', 'stars', 'wind', 'sparkles', 'fireflies', 'leaves', 'bubbles', 'sunshine', 'hearts', 'night', 'music'];
export const ACTIONS: Action[] = ['hop', 'bounce', 'wiggle', 'shake', 'tremble', 'spin', 'float', 'fly', 'dance', 'sleep', 'nod', 'wave', 'grow', 'shrink', 'tap'];

// Whole-word patterns (each tested against one lowercase word), so "starts" never reads as a star.
const EFFECT_WORDS: [Effect, RegExp][] = [
  ['rain', /^(rain|rains|rained|raining|rainy|raindrops?|drizzl\w*|puddles?)$/],
  ['snow', /^(snow\w*)$/],
  ['stars', /^(stars?|starry|starlight|twinkl\w*)$/],
  ['wind', /^(wind|winds|windy|breeze|breezy|blow|blows|blew|blowing|blown|gusts?|gusty)$/],
  ['sparkles', /^(sparkl\w*|magic|magical|glitter\w*|shimmer\w*)$/],
  ['fireflies', /^(firefly|fireflies)$/],
  ['leaves', /^(leaf|leaves|autumn)$/],
  ['bubbles', /^(bubbl\w*)$/],
  ['sunshine', /^(sun|suns|sunny|sunshine|sunlight|sunrise|morning)$/],
  ['hearts', /^(love|loves|loved|loving|hugs?|hugged|hugging|hearts?)$/],
  ['night', /^(night|nights|nighttime|tonight|midnight|dark|darker|darkness|evening|moonlight)$/],
  ['music', /^(sing|sings|sang|sung|singing|songs?|hum|hums|hummed|humming|music|musical|melody|tune)$/],
];
const ACTION_WORDS: [Action, RegExp][] = [
  ['hop', /^(jump\w*|hop|hops|hopped|hopping|leap|leaps|leapt|leaped|leaping)$/],
  ['bounce', /^(bounc\w*)$/],
  ['wiggle', /^(giggl\w*|laugh\w*|wiggl\w*)$/],
  ['tremble', /^(shiver\w*|trembl\w*|scared|afraid|shy|frightened|nervous)$/],
  ['shake', /^(shake|shakes|shook|shaking)$/],
  ['spin', /^(spin|spins|spun|spinning|twirl\w*)$/],
  ['float', /^(float\w*|drift\w*)$/],
  ['fly', /^(fly|flies|flew|flying|flap\w*|soar\w*)$/],
  ['dance', /^(danc\w*)$/],
  ['sleep', /^(sleep\w*|slept|asleep|snooz\w*|yawn\w*|dream\w*|nap|naps|napped|napping)$/],
  ['nod', /^(nod|nods|nodded|nodding)$/],
  ['wave', /^(wave|waves|waved|waving)$/],
  ['grow', /^(grow|grows|grew|growing|grown|big|bigger|huge)$/],
  ['shrink', /^(shrink\w*|shrank|shrunk|tiny|smaller)$/],
];

/** Up to 2 effects (first found, in text order) and the LAST action verb (what the hero did most recently). */
export function cuesFromText(text: string): { effects: Effect[]; action: Action | null } {
  const effects: Effect[] = [];
  let action: Action | null = null;
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const e = EFFECT_WORDS.find(([, re]) => re.test(w));
    if (e && effects.length < 2 && !effects.includes(e[0])) effects.push(e[0]);
    const a = ACTION_WORDS.find(([, re]) => re.test(w));
    if (a) action = a[0];
  }
  return { effects, action };
}
