# Brief — Dimi and the Missing Moon (as given, 2026-12-05)

Super-quick prototype. Demo first, polish later. State: event. Log start and end time of each phase.

**Look:** a sketchbook. Warm paper texture; every drawing is black pencil line art on white, placed with `mix-blend-mode: multiply` (no background removal). Signature moment: each drawing draws itself stroke by stroke in time with the narration, then a soft watercolour wash fades in under the lines.

**Stack:** Vite + React + TypeScript and a small Node server that holds the ElevenLabs key. List every package and ask once before installing.

**Phase 0 (15 min) — prove the drawing animation.** story.json (4 scenes: narration, Dimi's question, 4 options with id/label/reaction, outcome; then ending). 3 test assets with the ElevenLabs Image API (Dimi, telescope, bedroom window at night), style prompt: "loose black pencil line drawing, children's picture book, simple shapes, no shading, no text, on plain white paper" — price first. Try (a) vectorise PNG in JS → stroke-dashoffset → fill fade, and (b) brush-stroke mask revealing the PNG. Show both; user picks.

**Phase 1 (45 min) — app on placeholders, fully offline.** Branch-and-bottleneck engine; 4 big hand-drawn picture cards per scene (no emoji, no text needed); tap draws the option into the scene, plays its reaction, then the outcome, then the next scene. Scene renderer: background, Dimi, chosen option, all with draw-on whose duration matches the narrated line. Sample-data mode default: no network, no keys.

**Phase 2 (30 min) — real assets and voices** (batch-generated to /public): ~25 assets (Dimi ×3 poses; 3 backgrounds; moon, moon in cloud, freed glowing moon; 16 options). Designers may supply Dimi as SVG from Figma — use theirs. One narrator voice + one Dimi voice, ElevenLabs TTS with character timestamps; pre-generate every line, save audio + timestamps JSON, highlight each word as spoken. Price the batch first.

**Phase 3 (20 min) — the ending.** Recap from 4 short pre-generated clips, one per chosen option, then the fixed last line. No live generation. Final "book" view: the 4 scenes as pages with the child's choices.

**Stretch, in order:** 1) parent reads aloud, Scribe realtime follows the known script, drawing advances with their reading, replay uses their recording; 2) child says the option name, keyword match (Scribe); 3) personalise the ending line with an LLM (Langdock, server side).

**Rules:** keys only on the server, .env in .gitignore; no children's voices, photos or drawings stored or committed; no push without OK; price every paid run before it runs.

**Update during session:** ElevenLabs part deferred; goal = ready MVP.

## Story

Scene 1 — The disappearance. Narrator: "Once upon a time, Dimi looked outside his window and noticed something strange. The moon was gone!" Dimi: "Where did the moon go? How should we look for it?" Options: telescope, ask an owl, fly in a balloon, search with a flashlight. Outcome: Dimi discovers a mysterious glowing light behind a mountain.

Scene 2 — The mountain. Dimi: "Look! Something is glowing behind that mountain. How should we get there?" Options: climb a ladder, build a rocket, grow magical wings, ride a little train. Outcome: Dimi reaches the mountaintop and discovers the moon trapped inside a giant cloud.

Scene 3 — Free the moon. Dimi: "Oh no! The moon is stuck! How can we help?" Options: tickle the cloud, use a magic wand, blow the cloud away, sing it a song. Outcome: The moon is freed, and the entire world lights up.

Scene 4 — A little celebration. Dimi: "We did it! The moon is back! How should we celebrate?" Options: magical fireworks, dance with the stars, moonlight picnic, go home and dream.

Ending: "And that night, thanks to Dimi and his imaginative little friend, the moon shone brighter than ever. The end."

Scope: 1 main character, 3 backgrounds, 4 decision points × 4 options (256 paths), 1 ending. Visuals predefined; AI may personalise dialogue and final narration.
