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
echo "ELEVENLABS_API_KEY=..." > .env     # keys stay on the server, never in the browser
npm run server                           # API on :8787
npm run dev                              # app on http://localhost:5173
```

## Run the prototype (MVP2)
```sh
cd MVP2 && node server.mjs               # http://localhost:4173/?director=elevenlabs
```
