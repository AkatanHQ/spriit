# Spriite

**Character Master Sheet API & Studio** — generate consistent characters for videos, animations, and games from a single prompt, powered by [OpenRouter](https://openrouter.ai) image models.

Describe a character once, and Spriite produces a canonical hero render, a locked color palette, multi-angle turnaround views, core facial expressions, and an assembled 2400×1600 Master Sheet — then animates it into looping GIFs and engine-ready sprite strips.

[![Watch the demo](https://img.youtube.com/vi/6eCCegQ-fiE/maxresdefault.jpg)](https://youtu.be/6eCCegQ-fiE)

▶ *[Watch the demo on YouTube](https://youtu.be/6eCCegQ-fiE)*

## The Studio

| Master Sheet Composer | Animate |
|---|---|
| ![Master Sheet Composer](assets/mastersheet.png) | ![Animation Studio](assets/animation.png) |

## How the pipeline works

1. **Hero Character** — Generates a canonical full-body character render from your prompt. Optionally pass a **reference image** (sketch, photo, existing sprite) to redraw it in a chosen style (e.g. `pixel-art`); the prompt becomes optional.
2. **Locked Color Palette** — Extracts dominant HEX swatches from the hero render (background excluded) so every downstream stage stays on-model.
3. **Multi-Angle Turnaround** — Uses the hero + locked palette as references to generate **Front, 3/4, Side, and Back** orthographic views.
4. **Core Expressions** — Dual-references the hero and turnaround strip for consistent faces (**happy, sad, angry, surprised**, or your own list).
5. **Master Sheet Assembly** — Composites everything into a single `2400×1600` Master Sheet PNG plus a structured JSON manifest (`layout.regions` + `animation_manifest`).
6. **Animate** *(on demand)* — Pick any of **idle, walking, running, fighting, jumping** at **4, 6, 8, or 12** frames. Each action is drawn as one sprite strip using the sheet as reference, then sliced, feet-grounded and returned as a looping **GIF** + equal-cell **PNG sprite strip** for game engines.

## Running it

**Requirements:** Node.js 18+ and an [OpenRouter](https://openrouter.ai) API key (only needed for live generation — demo mode works without one).

```bash
# 1. Install dependencies (root + web + sdk each have their own)
npm install
npm --prefix web install
npm --prefix sdk install

# 2. Configure
cp .env.example .env
# Add your OPENROUTER_API_KEY in .env
# (or paste it in the web header / pass the X-OpenRouter-Key header per request)

# 3. Build & run — serves the Studio AND the REST API on :3400
npm run build:all
npm start
```

Open `http://localhost:3400` for the **Studio** and **REST API** — they share the same server.

### Development mode

```bash
# Terminal 1: API server with live reload on http://localhost:3400
npm run dev

# Terminal 2: SvelteKit studio with HMR on http://localhost:5178
npm run dev:web
```

### Other commands

```bash
npm test            # pipeline & API tests
npm run typecheck   # tsc --noEmit
npm run build       # API server only → dist/
npm run build:web   # Studio only → web/dist
npm run build:sdk   # SDK only → sdk/dist
```

## SDK

```ts
import { Spriite } from '@spriite/sdk';

const spriite = new Spriite({
  openRouterApiKey: process.env.OPENROUTER_API_KEY,
  baseUrl: 'http://localhost:3400',
});

const sheet = await spriite.sheets.create({
  prompt: 'a cheerful cyberpunk bicycle courier with a yellow jacket and glowing visor',
  // reference_image: `data:image/png;base64,${fs.readFileSync('sketch.png', 'base64')}`,
  style: 'anime',
  model: 'google/gemini-nano-banana-3',
  expressions: ['happy', 'sad', 'angry', 'surprised'],
  wait: true,
});

console.log(sheet.assets.master_sheet?.url);

// Stage 6 · Animate
const animated = await spriite.sheets.animate(sheet.id, {
  actions: ['idle', 'walk', 'run', 'fight', 'jump'],
  frames: 8,
});
console.log(animated.animations?.walk?.gif?.url);
```

### HTTP endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/healthz` | Health & OpenRouter configuration status |
| `GET` | `/v1/models` | Live reference-capable OpenRouter image models |
| `POST` | `/v1/sheets` | Run pipeline (`wait: true` for sync, `wait: false` for SSE streaming) |
| `GET` | `/v1/sheets` | List generated master sheets |
| `GET` | `/v1/sheets/:id` | Full manifest: assets, palette, regions |
| `GET` | `/v1/sheets/:id/events` | SSE stream of intermediate pipeline steps |
| `GET` | `/v1/sheets/:id/image` | Direct `2400×1600` Master Sheet PNG |
| `POST` | `/v1/sheets/:id/animations` | `{ actions, frames, fps?, wait? }` → GIF + sprite strip per action |
| `DELETE` | `/v1/sheets/:id` | Delete a master sheet and its assets |
| `POST/GET/DELETE` | `/v1/api-keys` | Manage Bearer API keys (`spr_live_…`) |

## Configuration

See [`.env.example`](.env.example). The only required value for live generation is `OPENROUTER_API_KEY` — everything else has local-dev defaults. Without a key you can still explore the pipeline in demo mode.

Set `SPRIITE_REQUIRE_API_KEY=true` in production to require `Bearer spr_live_…` keys on `/v1/*` routes (managed via `/v1/api-keys` or the API Docs page).

## Repo layout

```
src/    Express API server & pipeline stages
sdk/    @spriite/sdk — typed JS/TS client
web/    SvelteKit Studio (composer, animator, gallery, API docs)
tests/  Pipeline & API tests — npm test
```

## License

[MIT](LICENSE)
