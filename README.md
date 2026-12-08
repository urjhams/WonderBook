# Wunderbuch (WonderBook)

XDesign Hackathon Berlin, 5 Dec 2026. An interactive picture book that parent and child make up together, out loud.

| Folder | What it is |
|---|---|
| `MVP/` | **The demo app** (React + Vite). "Read a story" (Dimi and the Missing Moon) and "Create a story": draw your hero or describe a setting, then an ElevenLabs voice storyteller agent tells it with you, drawing each page and offering picture choices. Story music composed per idea with ElevenLabs text to music. |
| `MVP2/` | "And Then…" single-file prototype with three live directors: gpt-realtime, the ElevenLabs Agent (`?director=elevenlabs`, multi-voice) and an offline mock. |
| `context/` | Pitch and demo strategy prompt. |

## Run the demo (MVP)
```sh
cd MVP
npm install
cp .env.example .env                     # then fill in ELEVENLABS_API_KEY (keys stay on the server)
npm run server                           # API on :8787
npm run dev                              # app on http://localhost:5173
```

## Live: https://story.fdddf.com (backup: https://wunderbuch-story.dimi-missing-moon.workers.dev)
Cloudflare Worker on the free `workers.dev` address (`MVP/wrangler.jsonc`, `MVP/worker/index.mjs`): serves the Vite build and the `/api` routes. This branch deploys the backup; `main` deploys `story.fdddf.com`. First deploy:
```sh
cd MVP
npx wrangler login                              # once per machine
npm run deploy                                  # creates the Worker, prints the URL
npx wrangler secret put ELEVENLABS_API_KEY      # paste the key from MVP/.env
npx wrangler secret put STORYTELLER_AGENT_ID    # optional, defaults to agent/agent-id.json
```
Check: `curl https://<url>/api/health` should show `"elevenlabs":true`.
The Worker uses library sketches (no Image API) and caches generated music in the Workers Cache API.

## Run the prototype (MVP2)
```sh
cd MVP2 && cp .env.example .env          # fill in OPENAI_API_KEY and/or ELEVENLABS_API_KEY
node server.mjs                          # http://localhost:4173/?director=elevenlabs
```
