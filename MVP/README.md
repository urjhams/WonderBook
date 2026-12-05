# Dimi and the Missing Moon — prototype

Interactive sketchbook story: 4 scenes × 4 picture choices, every drawing draws itself stroke by stroke while the line is narrated, then a watercolour wash fades in.

```sh
npm install
npm run dev          # http://localhost:5173  — sample mode, no network, no keys
npm run server       # optional API stub on :8787 (reads ELEVENLABS_API_KEY from .env)
```

URL flags: `?lab` draw-on technique comparison (phase 0) · `?speed=3` faster playback · `?mute` no browser voice.

- Story: `src/story.json` (narration, question, 4 options with reaction + recap clip, outcome; ending line).
- Art: `public/art/*.svg` placeholders. Contract checked by `npm run check:art`: a `<g class="wash">` of flat fills, then a `<g class="ink">` of stroke-only `<path>`s in drawing order.
- Voice: browser speech synthesis as an offline stand-in. ElevenLabs (images, TTS with timestamps, Scribe) is deferred; keys stay in `.env` on the server only.
- Docs: `docs/STATE.md` (what we have, what's next), `docs/BRIEF.md`, `docs/REVIEW.md`, `docs/ART-BRIEF.md`, `docs/phase-log.md`, demo media in `docs/media/`.
