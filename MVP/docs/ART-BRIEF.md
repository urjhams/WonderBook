# Placeholder art brief

Given to the 4 parallel illustrator agents that drew `public/art/*.svg`. Reuse it for new assets or to brief designers; ElevenLabs output must meet the same contract (or be traced into it by `src/vectorise.ts`).

```
You are drawing placeholder art for a children's picture-book web app, "Dimi and the Missing Moon". Repo: /Users/quandinh/Documents/GitHub/WonderBook. Write each asset as public/art/<id>.svg (create the directory if needed). Write ONLY your assigned files.

LOOK: loose black pencil line drawing, children's picture book, simple shapes, no shading, no text, on plain white paper. Plus a soft watercolour wash under the lines.

FILE CONTRACT (enforced by `node scripts/check-art.mjs <id> ...` — run it and fix until all ok):
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">   (backgrounds use viewBox="0 0 800 500")
  <g class="wash"> ...flat filled shapes, no stroke, opacity 0.5-0.8, soft watercolour colours... </g>
  <g class="ink" fill="none" stroke="#2b2724" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"> ...ONLY <path d="..."/> elements... </g>
</svg>
Rules:
- ink: 8 to 50 <path> elements, NO fill on them, no circle/ellipse/rect (write circles as arc paths). Each path is one continuous pencil stroke, listed in natural drawing order (big outline first, then features, small details last) because the app animates them one by one with stroke-dashoffset. Give lines a hand-drawn feel: slightly wobbly cubic/quadratic curves, small overshoots, not perfect geometry. Keep shapes simple and bold, readable at 120px wide.
- wash: flat fills only (no gradients, no filters, no stroke); the app blurs them. Make the wash a little loose/offset from the lines, like real watercolour. Palette: night blue #9fb4d8, deep night #6f86b8, moon yellow #f4dc8a, glow #fbe9a6, skin #f3c9a8, pajama red #e9a0a0, cloud grey #c9ccd6, grass green #a9c98f, wood brown #c9a37a, lilac #c7b3e0, leaf #8fc1a9.
- No background rect on 400x400 assets (the paper shows through). No <text>, <image>, <style>, <script>, no ids that could clash.
- 400x400 objects: centred, occupying roughly 70% of the box, resting near the bottom (y≈360) if they stand on the ground.

DIMI (the hero, must look the same everywhere he appears): a small ~5 year-old child, big round head, a tuft of three hair spikes on top, two dot eyes, small round nose, simple curved smile, rosy cheek circles in wash, horizontally striped pyjamas (pajama red wash, stripes as ink lines), bare feet, simple mitten hands. Friendly, round, very simple.

SELF-REVIEW: after writing, render each file with `qlmanage -t -s 400 -o /private/tmp/claude-501/s/433470986598/scratchpad/art-preview public/art/<id>.svg` (mkdir -p that dir first) and Read the resulting PNG to look at it. Fix anything that is unrecognisable, off-centre, clipped or ugly. Do one improvement pass minimum. Recognisability by a 4-year-old matters most.

Return a one-line-per-file report: id, path count, ok/fail.
```

## Assignments

- **dimi:** dimi-looking (standing, turned slightly, one hand above eyes, looking up and out), dimi-asking (head tilted, one finger on chin, other palm up, curious eyebrows), dimi-celebrating (jumping, both arms up, huge smile, small motion marks), dream (Dimi asleep in a little bed under a blanket, pillow, closed eyes as curves, three small "z"-like squiggle strokes drawn as paths not text)
- **scenery:** bg-bedroom (viewBox 0 0 800 500: a cosy bedroom wall with a big window in the middle, curtains tied at both sides, window sill with a small potted plant; through the window a night sky (deep night/night blue wash) with a few stars but NO moon), bg-mountain (viewBox 0 0 800 500: night landscape, rolling hills in front, one big mountain centre-right, a soft glow wash halo rising behind the mountain peak, a few stars), bg-mountaintop (viewBox 0 0 800 500: rocky summit along the bottom third, huge open night sky above, scattered stars and tiny swirls), moon (a big round full moon with a few crater circles, moon yellow wash), moon-cloud (a giant puffy cloud filling most of the box with the moon visibly trapped inside it, peeking through a gap, cloud grey wash over most and moon yellow where the moon shows), moon-free (big round moon with craters plus radiating glow rays and little sparkles all around, moon yellow + glow wash)
- **options-1-2:** telescope (on a tripod, pointing up-right), owl (round owl on a branch, big eyes), balloon (hot-air balloon with basket and ropes), flashlight (torch with a beam drawn as two diverging lines and glow wash), ladder (tall wooden ladder leaning slightly), rocket (simple cartoon rocket with fins, round window, flame at bottom), wings (a pair of feathery magical wings, sparkles), train (a little steam train engine with one carriage, smoke puffs)
- **options-3-4:** feather (one big curvy feather), wand (magic wand with a star tip and sparkle trail), fan (an open folding fan with ribs, with a few wind swoosh lines coming off it), music (three or four music notes floating on a wavy line), fireworks (three bursts of radiating lines with dots), stars-dance (three five-pointed stars with little arms and legs dancing in a circle, motion lines), picnic (a wicker picnic basket on a checked blanket with a sandwich and an apple)
