# Dimi and the Missing Moon — prototype

Interactive sketchbook story: 4 scenes × 4 picture choices, every drawing draws itself stroke by stroke while the line is narrated, then a watercolour wash fades in.

```sh
npm install
npm run dev          # http://localhost:5173  — sample mode, no network, no keys
npm run server       # optional API stub on :8787 (reads ELEVENLABS_API_KEY from .env)
```

Create mode: `npm run server` + `npm run dev`, then "Create a story" (needs `ELEVENLABS_API_KEY` in `.env` and `npm run agent:create` once; replays the demo rehearsal offline).

URL flags: `?lab` draw-on technique comparison (phase 0) · `?speed=3` faster playback · `?mute` no browser voice.

- Story: `src/story.json` (narration, question, 4 options with reaction + recap clip, outcome; ending line).
- Art: `public/art/*.svg` placeholders. Contract checked by `npm run check:art`: a `<g class="wash">` of flat fills, then a `<g class="ink">` of stroke-only `<path>`s in drawing order.
- Voice: "Read a story" plays ElevenLabs narration baked into `public/voice/` (George narrates, Little Dude is Dimi; `eleven_v4` with word timestamps for the caption highlight). Works offline. Edit `src/story.json`, then `npm run voice:bake` (paid, only changed lines). Any line without a recording falls back to the browser voice.
- Create voice: speaking uses the ElevenLabs agent's own voice (WebRTC); typed stories run text-only and each storyteller line is spoken through `POST /api/say` (ElevenLabs TTS, same voice and model as the agent, nothing stored). Choice cards wait until the voice finishes.
- Story music (ElevenLabs text to music): when a Create story starts, `POST /api/music {idea}` composes a 30 s instrumental lullaby from the idea (`music_v2_5`, about 5 s) and the music button crossfades to it. Cached per idea in `server/cache/music/`; falls back to the default theme `public/music/dimi-theme.mp3` (also ElevenLabs text to music).
- Own ElevenLabs account: `agent/agent-id.json` points at the team agent. With a different key, create the same agent under your account and put `STORYTELLER_AGENT_ID=agent_…` in `.env` (the server prefers it).
- Docs: `docs/STATE.md` (what we have, what's next), `docs/BRIEF.md`, `docs/REVIEW.md`, `docs/ART-BRIEF.md`, `docs/phase-log.md`, demo media in `docs/media/`.
