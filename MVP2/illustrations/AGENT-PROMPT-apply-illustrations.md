Update the And Then… game so it uses our new illustration library instead of its hand-coded SVG art.

PROJECT
- Folder: ~/prototypes/and-then. Read NOTES.md first (whole file, especially the "Illustration generator" section).
- The game is the single file index.html, served by server.mjs (run start.command → localhost:4173).
- Library: illustrations/manifest.json lists 150 PNG assets (objects, animals, weather, buildings, 16 bear poses, 12 backgrounds). Use ONLY entries with "status": "approved". Each entry has file, width, height, anchor ({x,y} as fractions, bottom-centre = {0.5,1}), scale (display height relative to the bear standing = 1.0), tags, category.
- Review gallery: localhost:4173/illustrations/gallery.html. Style reference: illustrations/reference/sevde-bear-reference.jpg.

GOAL
Every thing in the world is drawn with the library's PNGs, so the game looks like Sevde's picture book: thick black marker lines, flat red/blue/yellow/green, white fills.

WHAT TO CHANGE
1. Back up index.html to index-before-illustrations.html first.
2. Entities: in artFor() / objArt() (and the emoji sticker() stand-ins), draw an SVG <image> of the matching approved asset, positioned by its anchor so it stands on the same ground point as today, and sized from its scale × one constant bear height (measure the current hero height on stage and use that). Preload all approved images at start. Do not put the #wobble filter on PNGs.
3. Build an explicit map from every kind in CATALOG / DRAWN_CHAR / DRAWN_OBJ / EMO_CHAR / EMO_OBJ to a manifest specId (e.g. bridge → wooden-bridge, tree → apple-tree or oak-tree, umbrella → umbrella, bird → little-bird). Where nothing fits, fall back to a tag search over approved assets, and only then to the old art.
4. Hero: the hero is drawn as the bear (bear-standing by default). Switch pose by what is happening: walking/moving → bear-walking, jump → bear-jumping, holding the umbrella → bear-holding-an-umbrella, waving at the end, sad on an obstacle, surprised when something new appears, thinking while waiting for the child, sleeping at night if idle. Keep the character's name as it is in the game today (the bear replaces only the drawing). Held items (umbrella, balloon…) keep using the heldBy logic, but skip the separate umbrella when the bear-holding-an-umbrella pose is shown.
5. Scenery: replace the painted buildScenery() layers with the bg-* backgrounds (1536×1024, cover the stage): meadow/day → bg-sunny-countryside, rain → bg-rainy-countryside, night → bg-nighttime-countryside, forest → bg-woodland-path, mountain → bg-mountain-landscape, seaside → bg-seaside, snow → bg-snowy-landscape, school → bg-school-exterior, plus classroom/bedroom/underwater/space if a place maps to them. Cross-fade when place/time/weather changes. Keep the animated rain/snow/stars layers on top, restyled as simple black-outlined marker shapes if they clash.
6. Things the library does not have: call POST /api/illustrations/find with {"text": "<what the child said>", "generate": true}. A "found" reply gives an asset to use at once. A reply with a job id means a new drawing has started: show the existing "imagining" sketch animation in that spot, poll GET /api/illustrations/job?id=… every 2 s, and swap in the PNG when it is done (new assets come back as "pending": use them in this story, they stay out of the shared library until approved in the gallery). Never redraw the whole scene for one new thing. On error keep the old stand-in art.
7. Make this look the default. Keep the old styles reachable via ?style=… as today, and add ?style=book for the new one; the style pill shows "picture book".

DO NOT
- Change illustrations/gen.mjs, the master prompt, config.json or the manifest, and do not generate library assets in bulk. Runtime generation goes only through /api/illustrations/find (the server enforces the budget).
- Put the OpenAI key, or any call to api.openai.com, in the browser.
- Change the director, the realtime tools, the event/undo engine, Missing Moon logic, or the voice-first layout beyond what the art swap needs.

CHECK BEFORE YOU SAY IT'S DONE
- Run #fast-demo, #fast-demo-free and #fast-demo-moon headless (Chrome, 1440 wide, and 500 wide) and look at the screenshots: nothing floating, cut off, wrongly scaled or overlapping the speech bubbles; no 404s in the network log.
- Print a table: every game kind → asset used (or "fallback"), and every place/time/weather → background.
- Update NOTES.md with what changed and the backup file name. Then open the game in Chrome.
