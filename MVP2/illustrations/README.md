# And Then… illustration library

A library of picture-book drawings for the storybook, all made to match one original drawing by our illustrator Sevde (`reference/sevde-bear-reference.jpg`). That drawing is the style anchor: it is sent with every generation request, and generated images are never used in its place.

## What's inside

| | |
|---|---|
| `assets/` | 153 PNGs, trimmed, transparent background (backgrounds are full-bleed 1536×1024) |
| `manifest.json` | One entry per asset: name, category, search tags, file, size, anchor point, display scale, model, cost, approval status |
| `assets.spec.json` | The list of what to draw (150 items) with descriptions and tags |
| `style/master-style.md` | The style prompt used for every image |
| `gen.mjs`, `lib/png.mjs` | The generator and its image checks (no dependencies, Node 22) |
| `gallery.html` | Review page: approve or reject, compare, generate more |
| `config.json`, `ledger.json` | Model, budget and request limits; log of what was spent |

**The drawings:** Timmy the bear in 16 poses (standing, walking, jumping, sleeping, waving, holding an umbrella…), 12 backgrounds (sunny, rainy and night countryside, mountains, woodland path, school, classroom, bedroom, snow, seaside, underwater, space), and objects in 9 groups: nature 17, tools 17, everyday 15, weather 14, animals 14, transport 13, water 12, buildings 11, magic 9. Three more were drawn on demand during play (`adhoc`).

150 of the 153 are approved. The story engine should only use approved ones.

## Using it

- **In the game:** read `manifest.json`, keep entries with `"status": "approved"`, place each image by its `anchor` (bottom-centre for things on the ground, centre for sky things) and size it by `scale` (height relative to the bear standing = 1.0).
- **Review gallery:** run `start.command` (or `node server.mjs`) in the folder above, then open `localhost:4173/illustrations/gallery.html`.
- **Find or draw at runtime:** `POST /api/illustrations/find` with `{"text": "a rocket", "generate": true}` returns a matching approved asset, or starts a new drawing in the background (poll `GET /api/illustrations/job?id=…`).
- **Draw more from the command line:** `node illustrations/gen.mjs one <id>`, `all`, `prompt <id>`, `status`.

Generating needs an `OPENAI_API_KEY` in a `.env` file next to `server.mjs` (not in this repo). Viewing and using the existing drawings needs no key.

## Good to know

- Models: gpt-image-2.6-flare for objects, gpt-image-2.6-sunburst for the bear and backgrounds. About $0.05 and 7–15 seconds per image; the whole library cost about $7.60.
- The generator stops at the budget in `config.json` ($10), never sends the same request twice, and stays under the account limit of 20 reference images per minute.
- The untrimmed originals (`raw/`, 109 MB) are not in the repo, so the `raw` paths in the manifest only resolve on the machine that generated them.
- Known redo candidate: "bear sleeping" is standing with closed eyes, not lying down.
