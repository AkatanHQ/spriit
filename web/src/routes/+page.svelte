<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/stores';
	import {
		ArrowRight,
		Cpu,
		Layers,
		Loader2,
		Plus,
		SlidersHorizontal,
		Sparkles,
		Wand2,
		Zap
	} from '@lucide/svelte';
	import {
		createSheetJob,
		fetchHealth,
		fetchModels,
		getSavedOpenRouterKey,
		getSheet,
		subscribeToSheet
	} from '$lib/api';
	import LightboxModal from '$lib/components/LightboxModal.svelte';
	import PipelineView from '$lib/components/PipelineView.svelte';
	import type {
		GenerationMode,
		HealthInfo,
		MasterSheet,
		OpenRouterModelInfo,
		StylePreset
	} from '$lib/types';

	const EXAMPLE_PROMPTS: Array<{ label: string; prompt: string; style: StylePreset; name: string }> = [
		{
			label: 'Pixel Art Wizard',
			prompt: 'create a wizard with a green hat and a staff in pixel art',
			style: 'pixel-art',
			name: 'Emerald Wizard'
		},
		{
			label: 'Anime Courier',
			prompt: 'a cheerful cyberpunk bicycle courier with a yellow jacket and glowing visor in anime style',
			style: 'anime',
			name: 'Kira the Courier'
		},
		{
			label: 'Cartoon Fox Explorer',
			prompt: 'a brave little red fox explorer wearing a cobalt scarf and leather satchel in 2d cartoon style',
			style: '2d-cartoon',
			name: 'Pip the Fox'
		},
		{
			label: 'Watercolor Knight',
			prompt: 'a friendly clockwork knight with brass armor and a teal cape in watercolor storybook style',
			style: 'watercolor',
			name: 'Sir Cogsworth'
		}
	];

	const STYLE_OPTIONS: Array<{ value: StylePreset; label: string }> = [
		{ value: 'auto', label: 'Auto (from prompt)' },
		{ value: 'pixel-art', label: 'Pixel Art' },
		{ value: 'anime', label: 'Anime Cel' },
		{ value: '2d-cartoon', label: '2D Cartoon' },
		{ value: '3d-render', label: '3D Stylized' },
		{ value: 'watercolor', label: 'Watercolor' },
		{ value: 'comic', label: 'Comic Ink' }
	];

	const DEFAULT_EXPRESSIONS = ['happy', 'sad', 'angry', 'surprised'];
	const EXTRA_EXPRESSIONS = ['excited', 'worried', 'smug', 'determined'];

	let prompt = $state('create a wizard with a green hat and a staff in pixel art');
	let characterName = $state('');
	let style = $state<StylePreset>('pixel-art');
	let model = $state('google/gemini-3.1-flash-image');
	let generationMode = $state<GenerationMode>('detailed');
	let selectedExpressions = $state<string[]>([...DEFAULT_EXPRESSIONS]);
	let customExpression = $state('');
	let demoMode = $state(false);

	let models = $state<OpenRouterModelInfo[]>([]);
	let health = $state<HealthInfo | null>(null);
	let activeSheet = $state<MasterSheet | null>(null);
	let submitting = $state(false);
	let formError = $state<string | null>(null);
	let lightbox = $state<{ src: string; title: string; subtitle?: string } | null>(null);

	let unsubscribe: (() => void) | null = null;

	onMount(async () => {
		try {
			const [healthRes, modelsRes] = await Promise.all([fetchHealth(), fetchModels()]);
			health = healthRes;
			models = modelsRes.models;
			if (modelsRes.default_model) {
				model = modelsRes.default_model;
			}
			// If neither server .env nor browser has an OpenRouter key yet, keep live mode selectable
			// but hint cleanly in UI.
		} catch {
			// API unavailable handled on submit
		}

		const sheetParam = $page.url.searchParams.get('sheet');
		if (sheetParam) {
			try {
				const loaded = await getSheet(sheetParam);
				activeSheet = loaded;
				if (loaded.status === 'running' || loaded.status === 'queued') {
					attachStream(loaded.id);
				}
			} catch {
				// Ignore invalid query param
			}
		}
	});

	onDestroy(() => {
		unsubscribe?.();
	});

	function attachStream(sheetId: string) {
		unsubscribe?.();
		unsubscribe = subscribeToSheet(sheetId, (event) => {
			activeSheet = event.sheet;
		});
	}

	function toggleExpression(expr: string) {
		if (selectedExpressions.includes(expr)) {
			if (selectedExpressions.length <= 1) return;
			selectedExpressions = selectedExpressions.filter((e) => e !== expr);
		} else if (selectedExpressions.length < 6) {
			selectedExpressions = [...selectedExpressions, expr];
		}
	}

	function addCustomExpression() {
		const cleaned = customExpression.trim().toLowerCase();
		if (!cleaned || selectedExpressions.includes(cleaned) || selectedExpressions.length >= 6) return;
		selectedExpressions = [...selectedExpressions, cleaned];
		customExpression = '';
	}

	function applyExample(ex: (typeof EXAMPLE_PROMPTS)[number]) {
		prompt = ex.prompt;
		style = ex.style;
		characterName = ex.name;
	}

	async function handleGenerate(event: SubmitEvent) {
		event.preventDefault();
		formError = null;

		const trimmed = prompt.trim();
		if (trimmed.length < 3) {
			formError = 'Describe your character first (at least 3 characters).';
			return;
		}

		if (!demoMode && !health?.openrouter_configured && !getSavedOpenRouterKey()) {
			formError =
				'No OpenRouter API key found. Click "Set OpenRouter Key" in the top bar (or toggle Demo Preview below to try the pipeline offline).';
			return;
		}

		submitting = true;
		try {
			const created = await createSheetJob({
				prompt: trimmed,
				character_name: characterName.trim() || undefined,
				style,
				model,
				generation_mode: generationMode,
				expressions: selectedExpressions,
				demo: demoMode
			});
			activeSheet = created;
			attachStream(created.id);
		} catch (err) {
			formError = err instanceof Error ? err.message : 'Failed to start generation';
		} finally {
			submitting = false;
		}
	}

	const isRunning = $derived(
		submitting || activeSheet?.status === 'queued' || activeSheet?.status === 'running'
	);
</script>

<div class="studio">
	<section class="hero-intro">
		<div class="hero-copy">
			<span class="eyebrow">
				<Sparkles size={13} /> Character Consistency Engine · Powered by OpenRouter
			</span>
			<h1>Generate a Production Master Sheet From One Prompt.</h1>
			<p class="muted">
				Spriite builds your canonical character, extracts a locked color palette, generates
				Front / 3/4 / Side / Back turnaround views, renders core facial expressions anchored to
				both, and merges everything into one animation-ready master sheet — in web & API form.
			</p>
		</div>
	</section>

	<form class="card composer" onsubmit={handleGenerate}>
		<div class="composer-main">
			<div class="prompt-label-row">
				<label for="character-prompt">Character Prompt</label>
				<div class="examples">
					{#each EXAMPLE_PROMPTS as ex (ex.label)}
						<button type="button" class="example-chip" onclick={() => applyExample(ex)}>
							{ex.label}
						</button>
					{/each}
				</div>
			</div>

			<textarea
				id="character-prompt"
				rows="3"
				bind:value={prompt}
				placeholder="e.g. create a wizard with a green hat and a staff in pixel art"
				disabled={isRunning}
			></textarea>

			<div class="controls-grid">
				<label class="field">
					<span>Character Name <small class="muted">(optional)</small></span>
					<input
						type="text"
						bind:value={characterName}
						placeholder="Auto-inferred from prompt"
						disabled={isRunning}
					/>
				</label>

				<label class="field">
					<span>Art Style</span>
					<select bind:value={style} disabled={isRunning}>
						{#each STYLE_OPTIONS as opt (opt.value)}
							<option value={opt.value}>{opt.label}</option>
						{/each}
					</select>
				</label>

				<label class="field">
					<span>OpenRouter Image Model</span>
					<select bind:value={model} disabled={isRunning}>
						{#if models.length === 0}
							<option value={model}>{model}</option>
						{:else}
							{#each models as m (m.id)}
								<option value={m.id}>
									{m.recommended ? '★ ' : ''}{m.name} (up to {m.max_reference_images} refs)
								</option>
							{/each}
						{/if}
					</select>
				</label>

				<div class="field">
					<span>Pipeline Mode</span>
					<div class="mode-toggle">
						<button
							type="button"
							class:active={generationMode === 'detailed'}
							onclick={() => (generationMode = 'detailed')}
							disabled={isRunning}
						>
							<SlidersHorizontal size={13} /> Detailed
						</button>
						<button
							type="button"
							class:active={generationMode === 'fast'}
							onclick={() => (generationMode = 'fast')}
							disabled={isRunning}
						>
							<Zap size={13} /> Fast (3 calls)
						</button>
					</div>
				</div>
			</div>

			<div class="expressions-row">
				<span class="expr-label">Core Expressions ({selectedExpressions.length}/6)</span>
				<div class="expr-chips">
					{#each [...new Set([...DEFAULT_EXPRESSIONS, ...EXTRA_EXPRESSIONS, ...selectedExpressions])] as expr (expr)}
						<button
							type="button"
							class="expr-chip"
							class:selected={selectedExpressions.includes(expr)}
							onclick={() => toggleExpression(expr)}
							disabled={isRunning}
						>
							{expr}
						</button>
					{/each}
					<div class="custom-expr">
						<input
							type="text"
							placeholder="Add emotion…"
							bind:value={customExpression}
							onkeydown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									addCustomExpression();
								}
							}}
							disabled={isRunning}
						/>
						<button
							type="button"
							class="btn icon-add"
							onclick={addCustomExpression}
							disabled={isRunning || !customExpression.trim()}
							aria-label="Add expression"
						>
							<Plus size={14} />
						</button>
					</div>
				</div>
			</div>
		</div>

		{#if formError}
			<div class="form-error">{formError}</div>
		{/if}

		<div class="composer-footer">
			<label class="demo-toggle">
				<input type="checkbox" bind:checked={demoMode} disabled={isRunning} />
				<span>
					<strong>Demo Preview Mode</strong>
					<small class="muted">Generate local SVG sprites without calling OpenRouter</small>
				</span>
			</label>

			<button type="submit" class="btn btn-primary generate-btn" disabled={isRunning}>
				{#if isRunning}
					<Loader2 size={16} class="spin" /> Running 5-Stage Pipeline…
				{:else}
					<Wand2 size={16} /> Generate Master Sheet <ArrowRight size={15} />
				{/if}
			</button>
		</div>
	</form>

	{#if activeSheet}
		<PipelineView
			sheet={activeSheet}
			onInspectImage={(img) => (lightbox = img)}
			onSheetUpdate={(updated) => (activeSheet = updated)}
		/>
	{:else}
		<section class="empty-blueprint card">
			<div class="bp-steps">
				<div class="bp-step">
					<span class="bp-num mono">01</span>
					<strong>Hero Character</strong>
					<p class="muted">Generates your canonical full-body character on a clean studio plate.</p>
				</div>
				<div class="bp-step">
					<span class="bp-num mono">02</span>
					<strong>Locked Color Palette</strong>
					<p class="muted">Extracts dominant HEX swatches directly from the hero render.</p>
				</div>
				<div class="bp-step">
					<span class="bp-num mono">03</span>
					<strong>Front / 3/4 / Side / Back</strong>
					<p class="muted">Uses the hero image + palette lock to keep proportions identical.</p>
				</div>
				<div class="bp-step">
					<span class="bp-num mono">04</span>
					<strong>Core Facial Expressions</strong>
					<p class="muted">Anchors happy, sad, angry & more to both the hero and turnaround.</p>
				</div>
				<div class="bp-step highlight">
					<span class="bp-num mono">05</span>
					<strong>Master Sheet + API</strong>
					<p class="muted">
						Merges everything into one 2400×1600 PNG + structured animation manifest.
					</p>
				</div>
			</div>
			<div class="bp-note">
				<Layers size={15} />
				<span>
					Tip: Try the <strong>Pixel Art Wizard</strong> example above — use your OpenRouter API key
					or toggle <strong>Demo Preview Mode</strong> to watch every intermediate step stream live!
				</span>
				<a href="/docs" class="mono bp-link"><Cpu size={13} /> Use via API</a>
			</div>
		</section>
	{/if}
</div>

<LightboxModal
	src={lightbox?.src ?? null}
	title={lightbox?.title ?? ''}
	subtitle={lightbox?.subtitle}
	onClose={() => (lightbox = null)}
/>

<style>
	.studio {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.hero-intro {
		padding: 0.4rem 0 0.2rem;
	}

	.hero-copy {
		max-width: 780px;
	}

	.eyebrow {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0.7rem;
		border-radius: 999px;
		background: var(--primary-soft);
		color: var(--primary);
		font-size: 0.78rem;
		font-weight: 600;
	}

	.hero-copy h1 {
		margin-top: 0.75rem;
		font-size: clamp(1.75rem, 3.6vw, 2.55rem);
		line-height: 1.08;
	}

	.hero-copy p {
		margin: 0.65rem 0 0;
		font-size: 0.98rem;
		line-height: 1.55;
	}

	.composer {
		overflow: hidden;
	}

	.composer-main {
		padding: 1.25rem 1.35rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.prompt-label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.prompt-label-row label {
		font-weight: 600;
		font-size: 0.92rem;
	}

	.examples {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.example-chip {
		padding: 0.25rem 0.65rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--bg);
		color: var(--muted);
		font-size: 0.76rem;
		font-weight: 500;
		cursor: pointer;
	}

	.example-chip:hover {
		border-color: var(--primary);
		color: var(--primary);
		background: var(--primary-soft);
	}

	textarea {
		width: 100%;
		resize: vertical;
		font-size: 0.98rem;
		line-height: 1.5;
	}

	.controls-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.85rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.field > span {
		font-size: 0.82rem;
		font-weight: 600;
	}

	.mode-toggle {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.3rem;
		padding: 0.2rem;
		border-radius: 9px;
		border: 1px solid var(--border);
		background: var(--bg);
	}

	.mode-toggle button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		padding: 0.42rem 0.5rem;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
	}

	.mode-toggle button.active {
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 1px 3px rgba(17, 22, 20, 0.1);
	}

	.expressions-row {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.expr-label {
		font-size: 0.82rem;
		font-weight: 600;
	}

	.expr-chips {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.expr-chip {
		padding: 0.32rem 0.7rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 500;
		text-transform: capitalize;
		cursor: pointer;
	}

	.expr-chip.selected {
		border-color: var(--primary);
		background: var(--primary-soft);
		color: var(--primary);
		font-weight: 600;
	}

	.custom-expr {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.custom-expr input {
		width: 130px;
		padding: 0.32rem 0.6rem;
		font-size: 0.8rem;
	}

	.icon-add {
		padding: 0.35rem 0.5rem;
	}

	.form-error {
		margin: 0 1.35rem 1rem;
		padding: 0.7rem 0.9rem;
		border-radius: 9px;
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 500;
	}

	.composer-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1rem;
		padding: 0.9rem 1.35rem;
		border-top: 1px solid var(--border);
		background: #f9faf8;
	}

	.demo-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.55rem;
		cursor: pointer;
	}

	.demo-toggle span {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}

	.demo-toggle strong {
		font-size: 0.84rem;
	}

	.demo-toggle small {
		font-size: 0.75rem;
	}

	.generate-btn {
		padding: 0.72rem 1.35rem;
		font-size: 0.95rem;
		font-weight: 600;
	}

	.empty-blueprint {
		padding: 1.35rem;
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
	}

	.bp-steps {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.8rem;
	}

	.bp-step {
		padding: 0.95rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--bg);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.bp-step.highlight {
		border-color: rgba(15, 157, 104, 0.35);
		background: #f2fbf7;
	}

	.bp-num {
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--primary);
	}

	.bp-step p {
		margin: 0;
		font-size: 0.82rem;
		line-height: 1.45;
	}

	.bp-note {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		padding: 0.75rem 0.95rem;
		border-radius: 9px;
		background: var(--surface-muted);
		font-size: 0.85rem;
	}

	.bp-link {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-weight: 600;
		font-size: 0.8rem;
	}

	@media (max-width: 980px) {
		.controls-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.bp-steps {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 600px) {
		.controls-grid,
		.bp-steps {
			grid-template-columns: 1fr;
		}
	}
</style>
