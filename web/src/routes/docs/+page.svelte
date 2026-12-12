<script lang="ts">
	import { onMount } from 'svelte';
	import { Check, Copy, KeyRound, Plus, Trash2 } from '@lucide/svelte';
	import { createApiKey, listApiKeys, revokeApiKey } from '$lib/api';
	import CodeBlock from '$lib/components/CodeBlock.svelte';
	import type { ApiKeyRecord } from '$lib/types';

	let keys = $state<ApiKeyRecord[]>([]);
	let newKeyName = $state('Production App');
	let newlyCreatedSecret = $state<string | null>(null);
	let copiedSecret = $state(false);

	const origin = $derived(
		typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3400'
	);

	onMount(async () => {
		try {
			keys = await listApiKeys();
		} catch {
			keys = [];
		}
	});

	async function handleCreateKey(event: SubmitEvent) {
		event.preventDefault();
		const created = await createApiKey(newKeyName);
		newlyCreatedSecret = created.api_key;
		keys = [
			{ id: created.id, name: created.name, prefix: created.prefix, created_at: created.created_at },
			...keys
		];
	}

	async function handleRevoke(id: string) {
		await revokeApiKey(id);
		keys = keys.filter((k) => k.id !== id);
	}

	async function copySecret() {
		if (!newlyCreatedSecret) return;
		await navigator.clipboard.writeText(newlyCreatedSecret);
		copiedSecret = true;
		setTimeout(() => (copiedSecret = false), 1500);
	}

	const quickStartTabs = $derived([
		{
			id: 'ts',
			label: 'TypeScript SDK',
			code: `import { Spriite } from '@spriite/sdk';

const spriite = new Spriite({
  apiKey: process.env.SPRIITE_API_KEY,
  baseUrl: '${origin}',
});

// 1. Synchronous master sheet generation (like OpenPixl)
const sheet = await spriite.sheets.create({
  prompt: 'create a wizard with a green hat and a staff in pixel art',
  style: 'pixel-art',
  model: 'google/gemini-3.1-flash-image',
  expressions: ['happy', 'sad', 'angry', 'surprised'],
  wait: true,
});

console.log('Master Sheet PNG:', sheet.assets.master_sheet?.url);
console.log('Palette HEX:', sheet.animation_manifest.palette_hex);
console.log('Pixel Regions:', sheet.layout?.regions);`
		},
		{
			id: 'stream',
			label: 'Streaming Steps (SSE)',
			code: `import { Spriite } from '@spriite/sdk';

const spriite = new Spriite({ baseUrl: '${origin}' });

// Stream every intermediate asset as each stage completes
const sheet = await spriite.sheets.createAndStream(
  {
    prompt: 'create a wizard with a green hat and a staff in pixel art',
    style: 'pixel-art',
  },
  (event) => {
    console.log(event.type, event.step, event.asset_key);
  }
);

console.log('Final Master Sheet:', sheet.assets.master_sheet?.url);`
		},
		{
			id: 'curl',
			label: 'cURL',
			code: `curl -X POST "${origin}/v1/sheets" \\
  -H "Authorization: Bearer $SPRIITE_API_KEY" \\
  -H "X-OpenRouter-Key: $OPENROUTER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "create a wizard with a green hat and a staff in pixel art",
    "style": "pixel-art",
    "model": "google/gemini-3.1-flash-image",
    "generation_mode": "detailed",
    "expressions": ["happy", "sad", "angry", "surprised"],
    "wait": true
  }'`
		},
		{
			id: 'python',
			label: 'Python',
			code: `import os, requests

res = requests.post(
    "${origin}/v1/sheets",
    headers={
        "Authorization": f"Bearer {os.environ.get('SPRIITE_API_KEY', '')}",
        "X-OpenRouter-Key": os.environ["OPENROUTER_API_KEY"],
    },
    json={
        "prompt": "create a wizard with a green hat and a staff in pixel art",
        "style": "pixel-art",
        "expressions": ["happy", "sad", "angry", "surprised"],
        "wait": True,
    },
)
res.raise_for_status()
sheet = res.json()

print("Master Sheet:", sheet["assets"]["master_sheet"]["url"])
print("Animation Manifest:", sheet["animation_manifest"])`
		}
	]);

	const responseTabs = [
		{
			id: 'response',
			label: 'MasterSheet JSON (Animation-Ready)',
			code: `{
  "id": "sht_9a4c12f8b0e1",
  "status": "completed",
  "character_name": "Wizard with a green hat",
  "style": "pixel-art",
  "model": "google/gemini-3.1-flash-image",
  "assets": {
    "character": { "url": ".../character.png", "width": 896, "height": 1152 },
    "palette": {
      "colors": [
        { "hex": "#1F8A5B", "role": "Primary", "name": "Emerald", "ratio": 0.42 },
        { "hex": "#F59E0B", "role": "Accent", "name": "Vivid Amber", "ratio": 0.19 }
      ],
      "image": { "url": ".../palette.png", "width": 1280, "height": 280 }
    },
    "turnaround": {
      "views": {
        "front": { "url": ".../turnaround-front.png" },
        "three_quarter": { "url": ".../turnaround-three_quarter.png" },
        "side": { "url": ".../turnaround-side.png" },
        "back": { "url": ".../turnaround-back.png" }
      },
      "strip": { "url": ".../turnaround-strip.png" }
    },
    "expressions": {
      "faces": {
        "happy": { "url": ".../expression-happy.png" },
        "sad": { "url": ".../expression-sad.png" },
        "angry": { "url": ".../expression-angry.png" },
        "surprised": { "url": ".../expression-surprised.png" }
      },
      "strip": { "url": ".../expressions-strip.png" }
    },
    "master_sheet": { "url": ".../master-sheet.png", "width": 2400, "height": 1600 }
  },
  "layout": {
    "width": 2400,
    "height": 1600,
    "regions": [
      { "id": "hero", "section": "hero", "x": 56, "y": 174, "width": 640, "height": 1290 },
      { "id": "turnaround_front", "section": "turnaround", "x": 764, "y": 408, "width": 383, "height": 532 }
    ]
  },
  "animation_manifest": {
    "ready": true,
    "master_sheet_url": ".../master-sheet.png",
    "palette_hex": ["#1F8A5B", "#F59E0B"],
    "angles": ["front", "three_quarter", "side", "back"],
    "expressions": ["happy", "sad", "angry", "surprised"]
  }
}`
		}
	];
</script>

<svelte:head><title>API Docs · Spriite</title></svelte:head>

<div class="docs-page">
	<header class="docs-header">
		<span class="pill green">OpenPixl-Style Developer API</span>
		<h1>Spriite Master Sheet API</h1>
		<p class="muted">
			Generate consistent character master sheets programmatically via HTTP or the
			<code>@spriite/sdk</code> TypeScript client. Designed so downstream animation and video
			pipelines can consume one single master sheet + exact pixel regions.
		</p>
	</header>

	<section class="doc-section">
		<h2>Quick Start</h2>
		<CodeBlock tabs={quickStartTabs} />
	</section>

	<section class="doc-section">
		<h2>REST Endpoints</h2>
		<div class="card table-wrap">
			<table>
				<thead>
					<tr>
						<th>Method</th>
						<th>Path</th>
						<th>Description</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td><code>GET</code></td>
						<td><code>/healthz</code></td>
						<td>Server status, default model, and OpenRouter configuration check.</td>
					</tr>
					<tr>
						<td><code>GET</code></td>
						<td><code>/v1/models</code></td>
						<td>Lists live reference-capable OpenRouter image generation models.</td>
					</tr>
					<tr>
						<td><code>POST</code></td>
						<td><code>/v1/sheets</code></td>
						<td>
							Run the 5-stage master sheet pipeline. Pass <code>wait: true</code> to block until
							finished, or <code>wait: false</code> to stream intermediate steps over SSE.
						</td>
					</tr>
					<tr>
						<td><code>GET</code></td>
						<td><code>/v1/sheets</code></td>
						<td>List all saved master sheets.</td>
					</tr>
					<tr>
						<td><code>GET</code></td>
						<td><code>/v1/sheets/:id</code></td>
						<td>Get full master sheet JSON manifest, intermediate asset URLs, palette, and regions.</td>
					</tr>
					<tr>
						<td><code>GET</code></td>
						<td><code>/v1/sheets/:id/events</code></td>
						<td>Server-Sent Events (SSE) stream of live intermediate step completions.</td>
					</tr>
					<tr>
						<td><code>GET</code></td>
						<td><code>/v1/sheets/:id/image</code></td>
						<td>Direct 2400×1600 PNG stream of the final composed Master Sheet.</td>
					</tr>
					<tr>
						<td><code>DELETE</code></td>
						<td><code>/v1/sheets/:id</code></td>
						<td>Delete a master sheet and all stored intermediate assets.</td>
					</tr>
					<tr>
						<td><code>POST / GET / DELETE</code></td>
						<td><code>/v1/api-keys</code></td>
						<td>Create, list, and revoke Spriite Bearer API keys (<code>spr_live_…</code>).</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>

	<section class="doc-section">
		<h2>Response Schema (Ready for Video & Animation)</h2>
		<p class="muted">
			Every completed master sheet returns the composed 2400×1600 PNG, every intermediate stage image,
			the locked HEX palette, pixel bounding boxes in <code>layout.regions</code>, and an
			<code>animation_manifest</code> object ready to feed into video/animation models.
		</p>
		<CodeBlock tabs={responseTabs} />
	</section>

	<section class="doc-section">
		<h2>API Keys</h2>
		<p class="muted">
			Generate Bearer API keys for server-to-server requests (enforce with
			<code>SPRIITE_REQUIRE_API_KEY=true</code> in <code>.env</code>).
		</p>

		<div class="card keys-card">
			<form class="key-create-row" onsubmit={handleCreateKey}>
				<input type="text" bind:value={newKeyName} placeholder="Key label (e.g. Video Worker)" />
				<button type="submit" class="btn btn-primary">
					<Plus size={14} /> Create API Key
				</button>
			</form>

			{#if newlyCreatedSecret}
				<div class="new-secret">
					<div>
						<strong>Save this key now — it is shown only once:</strong>
						<code class="mono">{newlyCreatedSecret}</code>
					</div>
					<button type="button" class="btn" onclick={copySecret}>
						{#if copiedSecret}
							<Check size={14} /> Copied
						{:else}
							<Copy size={14} /> Copy
						{/if}
					</button>
				</div>
			{/if}

			{#if keys.length === 0}
				<p class="muted empty-keys">No API keys created yet.</p>
			{:else}
				<div class="key-list">
					{#each keys as k (k.id)}
						<div class="key-row">
							<div class="key-info">
								<KeyRound size={15} />
								<div>
									<strong>{k.name}</strong>
									<small class="mono muted">{k.prefix} · {k.id}</small>
								</div>
							</div>
							<button type="button" class="btn btn-danger" onclick={() => handleRevoke(k.id)}>
								<Trash2 size={14} /> Revoke
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</section>
</div>

<style>
	.docs-page {
		max-width: 960px;
		display: flex;
		flex-direction: column;
		gap: 2.25rem;
	}

	.docs-header h1 {
		margin-top: 0.65rem;
		font-size: 2.1rem;
	}

	.docs-header p {
		margin: 0.55rem 0 0;
		font-size: 0.98rem;
		line-height: 1.6;
	}

	.doc-section {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.doc-section p {
		margin: 0;
		line-height: 1.55;
	}

	.table-wrap {
		overflow-x: auto;
	}

	table {
		width: 100%;
		border-collapse: collapse;
	}

	th,
	td {
		padding: 0.75rem 1rem;
		text-align: left;
		border-bottom: 1px solid var(--border);
		font-size: 0.88rem;
	}

	th {
		background: var(--surface-muted);
		font-size: 0.74rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
	}

	tr:last-child td {
		border-bottom: 0;
	}

	.keys-card {
		padding: 1.15rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.key-create-row {
		display: flex;
		gap: 0.6rem;
	}

	.key-create-row input {
		flex: 1;
	}

	.new-secret {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.75rem 0.9rem;
		border-radius: 9px;
		background: var(--primary-soft);
		border: 1px solid rgba(15, 157, 104, 0.35);
	}

	.new-secret strong {
		display: block;
		font-size: 0.8rem;
		margin-bottom: 0.25rem;
	}

	.empty-keys {
		margin: 0;
		font-size: 0.88rem;
	}

	.key-list {
		display: flex;
		flex-direction: column;
	}

	.key-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.7rem 0;
		border-top: 1px solid var(--border);
	}

	.key-info {
		display: flex;
		align-items: center;
		gap: 0.65rem;
	}

	.key-info strong,
	.key-info small {
		display: block;
	}
</style>
