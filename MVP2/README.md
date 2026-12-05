# MVP2: "And Then…" prototype (reference)

**Quick start**
1. `cd MVP2`, then create `.env` with `OPENAI_API_KEY=sk-...` (only needed for the live AI voice; never commit it).
2. Run `node server.mjs` (or double-click `start.command`) and open http://localhost:4173.
3. Live AI (gpt-realtime, typing): http://localhost:4173/?director=realtime, then pick Adventure or Free play. Add `&model=mini` for the cheaper model.
4. Without a key everything still runs on the built-in stand-in director (keyword rules + browser voices).

Hotkeys: S = next style · P = stage mode · D / ⋯ = behind the curtain (Events tab shows timings + cost) · 1–4 = Missing Moon choices.

---

# And Then… (XDesign Hackathon scope prototype)

Single file: `index.html`. Run `start.command` (serves on localhost:4173 so Chrome keeps the mic permission).

- Three engines in one file: DIRECTOR (mock keyword rules → structured events), WORLD (state → SVG, keyed entities, snapshot undo), AUDIO (WebAudio ambience + browser speech synthesis).
- To go real: replace `interpret()` + `adventureBeat()` with an LLM call that returns the same event objects; replace `speakLine()` with ElevenLabs; replace `artFor()` drawings with Sevde's PNGs.
- Scope board lives in "behind the curtain" → Scope tab; votes saved in localStorage (`andthen-scope`), per browser.
- Hotkeys: D = curtain, O = operator obstacle. Hashes: `#demo` self-playing adventure, `#demo-free`, `#fast-demo` (testing, no waits).
- Styles: styles.html compares six looks; index.html now uses the Ghibli-inspired one (flat version kept as index-flat-backup.html). Response times show under the input and per turn in the Events tab.
- Style switch: 'style' button top right or S key cycles painted / outline / cut-out / flat grain / bold crayon / doodle line; also ?style=gh|geo|cut|vec|bold|doodle. Current style name shown in a pill at the top (click = next). Each style = CSS block at the end of <style> + critterX()/treeX() functions.
- The Missing Moon (3rd mode): 4 scenes x 4 predefined choices (MOON array in index.html), tap/1-4/voice; props + Dimi lines + final narration vary by choice (mock personalisation). #fast-demo-moon autoplays.
- 5 Dec 2026 (after mentor call): voice-first layout — speech bubbles anchored above the speaker with word-by-word highlight, choice cards in the sky (big emoji, 1-2 word labels), big mic button, keyboard hidden behind ⌨, icon controls, short start page. P or ?stage=1 = stage mode (hides style pill, curtain, keyboard). Backup: index-before-text-layout.html

## Live AI director: gpt-realtime (5 Dec 2026)
- Run `start.command` (it now runs `node server.mjs`), then open `localhost:4173/?director=realtime` or use the "Try Adventure with the live AI voice" link on the start page. Add `&model=mini` for gpt-realtime-mini.
- Works in **Adventure** and **Free play** (Free play has its own prompt `RT_PROMPT_FREE` and tools `RT_TOOLS_FREE`: no obstacles, plus `add_river`; the storyteller's words light up in the top narration line). Missing Moon stays predefined.
- Typing only for now: no mic, no speech-to-text. The model speaks out loud over WebRTC (voice "marin"). Its transcript fills Timmy's speech bubble.
- Key: `OPENAI_API_KEY` in `.env`, read only by `server.mjs`. `POST /session` mints a 10-minute `ek_` key; the browser never sees the real key. The server refuses to serve `.env`, dotfiles and `*.mjs`.
- The model changes the world only through tools (spawn / set_weather / set_time / set_place / move / jump / remove / introduce_obstacle / resolve_obstacle / arrive_at_school / end_story). Their enums are the art catalogue. Each tool call goes through `rtEvents()` and then the same `apply()` as the mock director. Prompt: `RT_PROMPT`; tools: `RT_TOOLS`.
- Guards: 5-minute cap per session; a LIVE label (bottom left) shows the model. The Events tab shows, per turn: first tool call, world changed, voice started, and the running cost. The console prints the cost when the session ends.
- If there is no server, no key or no credit, it falls back to the stand-in director with a notice. Tested end to end on 5 Dec with credit on the account. A full run costs about $0.10–0.12. Per turn: first tool call 0.55–1.2 s, voice starts 1.2–3.4 s (up to 7 s when the model chains many tools).
- Rules enforced in code, not only in the prompt: an obstacle can't be solved in the turn it appears (the child must answer first); school only after 2 obstacles; no duplicate weather/time; friends step aside when the log falls; no invented names.
- Headless test driver: `tools/live-test.mjs` (run with the server up: `node tools/live-test.mjs "line 1" "line 2"`; `MODE=free` for Free play) (CDP, types lines, prints the tool log, timings and cost).
- Backup before this change: `index-before-realtime.html`.
- Speed-up: each tool call is answered at once (events decided against the world plus `RT.pend`, i.e. things spawned but not drawn yet); animations play afterwards in the world queue. Adventure progress is tracked separately in `RT.ob / RT.used / RT.solved / RT.arrived`, so steps can't repeat. Typing "the end" mid-obstacle still finishes at school.

## Live AI director: ElevenLabs Agent (5 Dec 2026)
- Open `localhost:4173/?director=elevenlabs` (or the "ElevenLabs voice" link on the start page), then pick Adventure or Free play. Missing Moon stays predefined.
- **Talk or type.** The mic button is back in live mode: the child speaks, the agent's own speech recognition hears them (`turn_eagerness: patient`, 15 s before it nudges). Typing still works (`user_message`).
- **Several voices in one session.** Timmy is the default voice; the agent wraps scene lines in `<Narrator>…</Narrator>` and invented friends in `<Friend>…</Friend>` (`tts.supported_voices`). gpt-realtime has one voice per session. Captions strip the tags; the recap attributes each part (Narrator lines read as story text).
- **Same contract as gpt-realtime.** `RT_PROMPT` / `RT_TOOLS` are the single source: the page posts them to `POST /el-session`, the server turns the tools into ElevenLabs client tools (`expects_response: true`), creates one agent per mode (updates it when the spec changes; ids cached in `.el-agents.json`, gitignored) and returns a signed URL. Each `client_tool_call` goes through the same `rtEvents()` → `apply()`; the tool result is `{ok, error?, world}` like before.
- **Key.** `ELEVENLABS_API_KEY` in `.env`, read only by `server.mjs`. The agent is private (`enable_auth`): the browser only gets a signed `wss://` URL.
- **Transport.** Raw WebSocket, no SDK, no dependencies: mic → 16 kHz PCM `user_audio_chunk`; agent audio is 16 kHz PCM played with WebAudio; the word being spoken is highlighted from the audio events' character alignment. Half duplex: while Timmy talks the mic sends silence, so he never hears himself (no barge-in; tap ⏹ to stop).
- **Measured (headless test, synthetic child voice, 3 runs):** every line transcribed correctly; child stops talking → Timmy's voice starts in 0.7–1.8 s (includes the patient end-of-turn wait); transcript → voice 0.33–0.6 s. A 6-line adventure to the end screen takes about 80 s and ≈ $0.11 of agent minutes at list price ($0.08/min; LLM cost not included).
- **Test driver:** `node tools/el-voice-test.mjs` with the server up. It stubs the mic with ElevenLabs TTS clips of a child's lines (generated once into `tools/test-output/`), speaks each line when Timmy is quiet, prints tool calls, raw replies and latency, and saves screenshots.
- **Known gaps:** the agent's default LLM (not pinned here) sometimes resolves the obstacle with its own idea (a bridge) instead of the child's; no barge-in; per-voice audio was not checked by ear yet; Safari not tested.
- Fallback: no server, no key or a failed connection → notice + the stand-in director, as before.
