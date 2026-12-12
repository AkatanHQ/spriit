# Spriite

**Spriite** generates production **Character Master Sheets** powered by **OpenRouter** so you can build consistent videos, animations, and scenes from a single prompt.

## How the pipeline works

1. **Stage 1 · Hero Character** — Generates a canonical full-body character render from your prompt via OpenRouter (`POST /api/v1/images`).
2. **Stage 2 · Locked Color Palette** — Extracts dominant HEX swatches directly from the Stage 1 image (excluding background) and renders a swatch card.
3. **Stage 3 · Multi-Angle Turnaround** — Passes the Stage 1 Hero image as a visual reference (`input_references`) + locked HEX palette to generate **Front, 3/4, Side, and Back** views.
4. **Stage 4 · Core Expressions** — Passes **both** the Stage 1 Hero image **and** the Stage 3 Turnaround strip as dual references to generate consistent core faces (**happy, sad, angry, surprised**, or custom expressions).
5. **Stage 5 · Master Sheet Assembly** — Merges all assets into a single `2400×1600` studio Master Sheet PNG + structured JSON manifest (`layout.regions` + `animation_manifest`) ready for downstream video/animation pipelines.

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
  style: 'pixel-art',
  model: 'google/gemini-3.1-flash-image',
  expressions: ['happy', 'sad', 'angry', 'surprised'],
  wait: true,
});

console.log(sheet.assets.master_sheet?.url);
console.log(sheet.animation_manifest);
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
| `DELETE` | `/v1/sheets/:id` | Delete a master sheet and its assets |
| `POST / GET / DELETE` | `/v1/api-keys` | Manage Bearer API keys (`spr_live_…`) |
