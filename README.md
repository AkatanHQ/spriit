# Spriite

**Spriite** generates production **Character Master Sheets** powered by **OpenRouter** so you can build consistent videos, animations, and scenes from a single prompt.

## How the pipeline works

1. **Stage 1 · Hero Character** — Generates a canonical full-body character render from your prompt via OpenRouter (`POST /api/v1/images`). Optionally pass a **reference image** (sketch, photo, existing sprite): the hero is redrawn from it in the chosen style, e.g. `style: 'pixel-art'` to pixelate it. The prompt becomes optional when a reference is given.
2. **Stage 2 · Locked Color Palette** — Extracts dominant HEX swatches directly from the Stage 1 image (excluding background) and renders a swatch card.
3. **Stage 3 · Multi-Angle Turnaround** — Passes the Stage 1 Hero image as a visual reference (`input_references`) + locked HEX palette to generate **Front, 3/4, Side, and Back** views.
4. **Stage 4 · Core Expressions** — Passes **both** the Stage 1 Hero image **and** the Stage 3 Turnaround strip as dual references to generate consistent core faces (**happy, sad, angry, surprised**, or custom expressions).
5. **Stage 5 · Master Sheet Assembly** — Merges all assets into a single `2400×1600` studio Master Sheet PNG + structured JSON manifest (`layout.regions` + `animation_manifest`) ready for downstream video/animation pipelines.
6. **Stage 6 · Animate** *(on demand)* — Pick any of **idle, walking, running, fighting, jumping** and a frame count (**4, 6, 8 or 12**). For each action the model draws the whole cycle as one sprite strip using the Master Sheet, Hero and Side view as references; Spriite then slices the strip into frames, centers each on the upper body, pins the feet to one ground line (jumps keep their height), and returns a looping **animated GIF** plus an equal-cell **PNG sprite strip** for game engines.

## Quick start

```bash
cp .env.example .env
# Add your OPENROUTER_API_KEY in .env (or paste it in the web tool header / pass X-OpenRouter-Key)

npm run build:all
npm start
```

Open `http://localhost:3400` for both the **Spriite Web Studio** and the **REST API**.

For live reload during development:

```bash
# Terminal 1: API server on http://localhost:3400
npm run dev

# Terminal 2: SvelteKit web tool on http://localhost:5178
npm run dev:web
```

## API & SDK (OpenPixl-style)

```ts
import { Spriite } from '@spriite/sdk';

const spriite = new Spriite({
  openRouterApiKey: process.env.OPENROUTER_API_KEY,
  baseUrl: 'http://localhost:3400',
});

const sheet = await spriite.sheets.create({
  prompt: 'create a wizard with a green hat and a staff in pixel art',
  // reference_image: `data:image/png;base64,${fs.readFileSync('sketch.png', 'base64')}`,
  style: 'pixel-art',
  model: 'google/gemini-3.1-flash-image',
  expressions: ['happy', 'sad', 'angry', 'surprised'],
  wait: true,
});

console.log(sheet.assets.master_sheet?.url);
console.log(sheet.animation_manifest);

// Stage 6 · Animate
const animated = await spriite.sheets.animate(sheet.id, {
  actions: ['idle', 'walk', 'run', 'fight', 'jump'],
  frames: 8,
});
console.log(animated.animations?.walk?.gif?.url);
```

### Main HTTP endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/healthz` | Health & OpenRouter configuration status |
| `GET` | `/v1/models` | Live reference-capable OpenRouter image models |
| `POST` | `/v1/sheets` | Run pipeline (`wait: true` for sync, `wait: false` for SSE streaming) |
| `GET` | `/v1/sheets` | List generated master sheets |
| `GET` | `/v1/sheets/:id` | Get full sheet manifest, intermediate assets, palette & regions |
| `GET` | `/v1/sheets/:id/events` | Real-time SSE stream of intermediate steps |
| `GET` | `/v1/sheets/:id/image` | Direct `2400×1600` Master Sheet PNG |
| `POST` | `/v1/sheets/:id/animations` | Stage 6: `{ actions: ['idle','walk','run','fight','jump'], frames: 8, fps?, wait? }` → GIF + sprite strip per action |
| `DELETE` | `/v1/sheets/:id` | Delete a master sheet and its assets |
| `POST / GET / DELETE` | `/v1/api-keys` | Manage Bearer API keys (`spr_live_…`) |
