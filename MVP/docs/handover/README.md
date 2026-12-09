# Wunderbuch: design handover (state on 9 Dec 2026)

Everything needed to pick this work up again after the hackathon (XDesign Hackathon, 5 Dec 2026). Read this first, then `../STATE.md` for the engine side.

## Where things are

| What | Where |
|---|---|
| App (Vite + React + TypeScript) | `MVP/` — run `cd MVP && npm install && npm run dev` (port 5173 or 5174) |
| Voice server for Create | `cd MVP && npm run server` (port 8787, needs `ELEVENLABS_API_KEY` in `MVP/.env`, never committed) |
| Timmy free play ("And Then…" bear build) | `MVP2/` on branch `MVP2` — run `node server.mjs` there (port 4173) |
| Live site | https://story.fdddf.com (shows Timmy only after a new deploy) |
| Branches | `design` = design work · `MVP2` = design merged with the bear build · `lite` = single-page build without voice · `mvp` = engine branch |
| Short deck (6 slides, the one presented) | https://claude.ai/artifact/BjkeZwewrkZGhVaVvsKmK2 — source snapshot in `deck-short/` |
| Long deck (17 slides) | https://claude.ai/artifact/Hw3tRpFBWZoyaYJcptFqNR — source snapshot in `deck-long/` |
| Lite build as a page | https://claude.ai/artifact/TddGeX9wWzFFm4j4gEwbH8 |

The deck links are private to their owner until shared. The snapshots here are copies taken on 9 Dec; the decks themselves are the source of truth.

## What was built in the design pass

- **Two worlds.** Dimi's world (pencil and watercolour) and Timmy's World (bold outlines, primary colours). A square world button sits under the music button, with a dashed divider above it. `document.documentElement.dataset.world = 'timmy'` switches the theme; all Timmy rules are `:root[data-world=timmy] …` at the end of `src/styles.css`.
- **Timmy's home.** Same layout as Dimi's home: WUNDERBUCH logo in Timmy's colours (`Logo` takes a `colors` prop), logo animation, two cards (Read a story / Create a story), Sound, Music and World buttons in fixed slots.
- **Timmy and the Lost Rainbow.** A second predefined story in the same engine: `src/story-timmy.json`, pictures in `public/timmy/`. The engine gained an `Art` component (ids starting `t/` are images, others are stroke-drawn SVGs), scene `lines`, `extra`, `outcomeBg`, `gray`, option `hero`, `lines`, `outcome`, and ending `pre`, `intro`, `extra`. The village is grey until the rainbow returns.
- **Timmy's Create.** Reuses the main Draw / Describe screens in Timmy style, then hands off to Timmy's free play (an iframe on the bear build at `VITE_TIMMY_URL` or `:4173`, hash `#go-free`).
- **Home button everywhere**, including the reader, the book view and Create.
- **iPad fix.** Choice cards collapsed to thin black lines in WebKit; the picture is now sized instead of the button (`.reader .card` rules in `styles.css`). Checked in desktop Chrome at iPad size only — verify on a real iPad after the next deploy.

## Demo shortcuts (URL flags)

- `?nointro` skip the logo animation · `?mute` no voice · `?speed=N` faster narration · `?create` open Create
- `?from=N` skip to scene N of a story (earlier choices = first option)
- `#timmy` Timmy's home · `#timmy-story` start Timmy's story · `#dimi-story` start Dimi's story
- Last scene of each story: `/?nointro&from=3#timmy-story` and `/?nointro&from=3#dimi-story`
- Bear build: `http://localhost:4173/#go-free` (also `#go-adventure`, `#go-moon`) hides its start page and style switcher

## Known limits

- Timmy's Create hand-off needs the bear build running next to the app; the child's drawing is not carried into free play.
- The Sound button on Timmy's home is not wired to the bear build.
- Timmy's story has no sound effects, no ElevenLabs voices and one dragon pose.
- The bear build's live AI voice (OpenAI realtime) needs a valid `OPENAI_API_KEY` in its own `.env`; the key used at the hackathon has been invalidated. Without it the stand-in storyteller runs.
- On the development Mac, port 8787 was held by another project, so `/api/...` returned 404 and Create's voice chat did not start. Free the port before running `npm run server`.
- `mvp` has commits that are not in `design`; that merge is untested.

## Open ideas (not built)

- Story chooser as a book spread instead of two buttons.
- Darker title colours, clearer Create card copy, a friendly error instead of "Error: not found", quieter music while the microphone is on.
- From the deck's "what comes next": parents read in their own cloned voice, children create their own characters, new pictures generated live in the hand-drawn look, later e-ink tablets.

## Deck notes

- Look: paper background, pencil-outlined cards, the four logo colours (`#E9A7A0`, `#F2D27A`, `#9FB8D8`, `#B9D39A`) with ink `#2B2724`, fonts Fredoka and Nunito Sans.
- The drawings that draw themselves are the app's own SVGs with one looped animation per stroke (see `deck-short/slides/drawings.html`).
- Audience wording agreed with the team: "Interactive stories for children", ages 4 to 8, a grown-up beside them.
- Still missing: the ElevenLabs logo in the blue box on slide 2 (no logo file was supplied).

## Rules that stay in force

Keys only on the server, never in the client. Never store children's voices, photos or drawings. Price every paid AI run before it runs. No push without an OK.
