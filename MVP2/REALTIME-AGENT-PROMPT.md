# Task: add a GPT Realtime "director" to And Then… (Adventure mode)

## Context
- Prototype: `~/prototypes/and-then/index.html` (one HTML file). Read `NOTES.md` first. Run it with `start.command` (localhost:4173; the mic needs localhost or https).
- The app already has three separate engines. Keep them separate:
  - **DIRECTOR**: mock keyword rules (`interpret()`, `adventureBeat()`, `solve()`, `obstacleEvents()`, `finale()`) that turn what the child says into structured events (`spawn_character`, `change_weather`, `introduce_obstacle`, `resolve_obstacle`, `objective_done`, `conclude_story`, …).
  - **WORLD**: the `state` object plus `render()`.
  - **AUDIO**: WebAudio, plus browser `speechSynthesis` through `speakLine()`.
- Input today: `webkitSpeechRecognition` → `hear()`.
- Goal: as an experiment, replace the mock director and the browser speech with OpenAI's realtime speech-to-speech model, **in Adventure mode only**, behind a switch. Do not touch the visual engine, the styles or the Missing Moon mode.

## First
- Copy `index.html` to `index-before-realtime.html`.
- Check endpoint names, event names and session fields against the **current** OpenAI Realtime docs before coding. As of writing:
  - model `gpt-realtime` (cheaper: `gpt-realtime-mini`);
  - the server mints an ephemeral key with `POST /v1/realtime/client_secrets`;
  - the browser connects over WebRTC with `POST /v1/realtime/calls` (SDP offer);
  - events travel on the `oai-events` data channel.

## Build
1. **A small local server** (`server.mjs`, Node 20):
   - serves the folder, replacing `python -m http.server`;
   - `POST /session` mints an ephemeral client secret using `OPENAI_API_KEY` from `.env`;
   - the key is never sent to the browser, never stored in localStorage and never committed (add `.env` to `.gitignore`);
   - update `start.command` so it runs this server.
2. **Switch.** `?director=realtime` turns the realtime director on; the mock stays the default. Connect over WebRTC:
   - the mic track goes in;
   - the model's audio comes out through an `<audio>` element;
   - the data channel carries events.
3. **The model talks; tools move the world.** Define function tools that map one-to-one onto the event types that already exist. Send every tool call through the same function the mock director uses to apply events (find it). Use strict schemas, with enums wherever possible:
   - `spawn(kind, name?, near?)`: `kind` is an enum built from what we can actually draw (critters, props, trees, the emoji stand-ins already in the code). If the child asks for something we have no art for, the model picks the closest kind.
   - `set_weather(rain|snow|wind|clear|storm)`, `set_time(day|dusk|night)`, `set_scene(farm|forest|seaside|mountain)`
   - `move(name, to)`, `animate(name, jump|fly|swim|dance|spin|wave)`
   - `introduce_obstacle(river|fallen_tree|dark|…)`, `resolve_obstacle(how, prop?)`
   - `objective_done()`, `conclude_story(recap)`

   This enum catalogue is the "predefined dataset" the engineers asked for: the child can say anything, but the world only changes with things we have art for.
4. **Instructions** (session prompt), built on the Adventure spine:
   - You are the narrator and Timmy, a small mouse who has to get to school. The listener is a child aged 5–8 who speaks, not types.
   - Fixed: the goal (school), 2 obstacles, then the finale. The child decides **how** each obstacle is solved ("we control the what, the child controls the how").
   - Each turn: at most 2 short sentences (about 20 words), ending with one open question.
   - Say "yes, and…" to everything. Never say no. If an idea is impossible, make it magical, but still use the catalogue.
   - Call the tool **before** describing a change, so the picture moves while the voice describes it.
   - If the child is silent for about 8 seconds, offer two ideas ("Maybe a boat? Or a really big jump?").
   - After the second obstacle: reveal the school, then call `objective_done` and `conclude_story`, with a 2-sentence recap that uses the child's own ideas.
   - Kid-safe: nothing scary or violent; steer gently away. English only.
5. **Turn detection for kids:** semantic VAD with low eagerness, because children pause mid-sentence. Keep barge-in: when the child interrupts, Timmy stops talking.
6. **Text stays minimal, as it is now:**
   - The model's output-audio transcript fills the existing speech bubble (`#caption`, with word highlighting).
   - Input transcription shows what the child said in `#interim`.
   - Add no new text panels.
7. **Timing.** Keep the `TM` readout and log it per turn in the Events tab: child stops speaking (`speech_stopped`) → first tool call → first audio. This is the number to compare against the mock director.
8. **Cost guard:**
   - cap a session at 5 minutes; the ⏹ button closes the peer connection;
   - log the usage from each `response.done` to the console, with a rough $ estimate;
   - show a small "LIVE · gpt-realtime" label, so it is always clear what is real and what is mock.
9. **Fallback.** If `/session` fails or there is no key, show a short notice and fall back to the mock director. The demo must never die.

## Voice note
One realtime session has one voice: it can't change after the first audio. Use it for both the narrator and Timmy. Don't attempt per-character voices in this step.

## Don't
- Don't put the API key anywhere in the client.
- Don't remove the mock director, the Missing Moon mode or the style switch.
- Don't generate images. The art stays our SVG catalogue.

## Done when
- With `?director=realtime`, I say "he jumps over the river": Timmy jumps, the river is resolved, Timmy answers out loud, and the latency is logged.
- A full Adventure run reaches the school in under 3 minutes.
- Without a key, the same run falls back to the mock director.
- `NOTES.md` is updated with how to run it, the measured latency and the cost of one run.
