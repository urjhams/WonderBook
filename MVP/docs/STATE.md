# Current state — 2026-12-05

**Status:** MVP ready. Runs fully offline (no network, no keys): `cd MVP && npm install && npm run dev`.

## Done
- Phase 0: draw-on animation proven. `/?lab` shows (a) vector strokes + wash vs (b) brush mask on 3 assets, plus (a) on PNGs via an in-browser centerline tracer (`src/vectorise.ts`, test: `node scripts/vectorise.test.ts`). Picked: **(a)**.
- Phase 1: story engine (4 scenes × 4 picture cards, branch + bottleneck), scene renderer with draw-on timed to the narrated line, word highlighting, 25 hand-drawn SVG placeholders (`public/art`, checked by `npm run check:art`).
- Phase 3: recap from 4 per-choice clips + fixed last line; book view of the 4 pages with the child's choices.
- Review: 3-lens review, 10 confirmed defects fixed (speech fallbacks, restart redraw, offline voices, layout on phones, a11y).
- Voice stand-in: browser speech synthesis (local voices only), toggle "read aloud". `?speed=N`, `?mute` for demos.

## Deferred
- Phase 2 (ElevenLabs): ~25 generated images, narrator + Dimi TTS with character timestamps, batch to `public/`. Price first, then OK. Test tracer on one real ElevenLabs PNG before relying on (a) for generated art. Designer SVGs from Figma replace placeholders when available (same art contract).
- Stretch: parent read-along with Scribe realtime; spoken option matching; LLM-personalised ending (Langdock, server side).
- Server (`server/index.mjs`) is a stub: `/api/health` only. Key lives in `.env` (gitignored).

## Rules in force
Keys only on server; no children's voices, photos or drawings stored or committed; no push without OK; price every paid run first.

Phase timings: `docs/phase-log.md`.
