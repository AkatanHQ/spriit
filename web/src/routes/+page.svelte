<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/stores';
	import { replaceState } from '$app/navigation';
	import {
		Clapperboard,
		Cpu,
		ImagePlus,
		Layers,
		Loader2,
		Plus,
		SlidersHorizontal,
		Wand2,
		X,
		Zap
	} from '@lucide/svelte';
	import { prepareReferenceImage, type PreparedImage } from '$lib/image';
	import {
		createAnimations,
		createSheetJob,
		fetchHealth,
		fetchModels,
		getSavedOpenRouterKey,
		getSheet,
		subscribeToSheet
	} from '$lib/api';
	import AnimateComposer from '$lib/components/AnimateComposer.svelte';
	import AnimationOutput from '$lib/components/AnimationOutput.svelte';
	import LightboxModal from '$lib/components/LightboxModal.svelte';
	import PipelineView from '$lib/components/PipelineView.svelte';
	import SheetStatusRail from '$lib/components/SheetStatusRail.svelte';
	import type {
		AnimationAction,
		GenerationMode,
		HealthInfo,
		MasterSheet,
		OpenRouterModelInfo,
		StylePreset
	} from '$lib/types';

	type Mode = 'sheet' | 'animate';

	const EXAMPLE_PROMPTS: Array<{ label: string; prompt: string; style: StylePreset; name: string }> = [
		{
			label: 'Pixel Wizard',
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
			label: 'Cartoon Fox',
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

	// Master sheet composer
	let prompt = $state('create a wizard with a green hat and a staff in pixel art');
	let characterName = $state('');
	let style = $state<StylePreset>('pixel-art');
	let model = $state('google/gemini-3.1-flash-image');
	let generationMode = $state<GenerationMode>('detailed');
	let selectedExpressions = $state<string[]>([...DEFAULT_EXPRESSIONS]);
	let customExpression = $state('');
	let demoMode = $state(false);
	let reference = $state<PreparedImage | null>(null);
	let referenceError = $state<string | null>(null);
	let dragOver = $state(false);
	let fileInput: HTMLInputElement | undefined = $state();

	// Animate composer
	let animActions = $state<AnimationAction[]>(['idle', 'walk', 'run', 'fight', 'jump']);
	let animFrames = $state(8);
	let animFps = $state<number | null>(null);
	let animSubmitting = $state(false);
	let animError = $state<string | null>(null);
	let animFocus = $state<{ action: AnimationAction; seq: number } | null>(null);

	let mode = $state<Mode>('sheet');
	let models = $state<OpenRouterModelInfo[]>([]);
	let health = $state<HealthInfo | null>(null);
	let activeSheet = $state<MasterSheet | null>(null);
	let submitting = $state(false);
	let formError = $state<string | null>(null);
	let lightbox = $state<{ src: string; title: string; subtitle?: string } | null>(null);

	let unsubscribe: (() => void) | null = null;
	let pollTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(async () => {
		try {
			const [healthRes, modelsRes] = await Promise.all([fetchHealth(), fetchModels()]);
			health = healthRes;
			models = modelsRes.models;
			if (modelsRes.default_model) model = modelsRes.default_model;
		} catch {
			// API unavailable — surfaced on submit
		}

		const sheetParam = $page.url.searchParams.get('sheet');
		if (sheetParam) {
			try {
				const loaded = await getSheet(sheetParam);
				activeSheet = loaded;
				if (loaded.status === 'running' || loaded.status === 'queued') attachStream(loaded.id);
				if ($page.url.searchParams.get('tab') === 'animate') mode = 'animate';
			} catch {
				// Ignore invalid query param
			}
		}
	});

	onDestroy(() => {
		unsubscribe?.();
		if (pollTimer) clearTimeout(pollTimer);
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

	async function useReferenceFile(file: File | undefined | null) {
		if (!file) return;
		referenceError = null;
		try {
			reference = await prepareReferenceImage(file);
		} catch (err) {
			referenceError = err instanceof Error ? err.message : 'Could not read that image.';
		}
	}

	function handlePaste(event: ClipboardEvent) {
		if (mode !== 'sheet' || isRunning) return;
		const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
		if (file) {
			event.preventDefault();
			useReferenceFile(file);
		}
	}

	async function handleGenerate(event: SubmitEvent) {
		event.preventDefault();
		formError = null;

		const trimmed = prompt.trim();
		if (trimmed.length < 3 && !reference) {
			formError = 'Describe your character (at least 3 characters) or add a reference image.';
			return;
		}
		if (!demoMode && !health?.openrouter_configured && !getSavedOpenRouterKey()) {
			formError =
				'No OpenRouter API key found. Click "Set OpenRouter Key" in the top bar, or turn on Demo mode to try it offline.';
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
				reference_image: reference?.dataUrl,
				demo: demoMode
			});
			activeSheet = created;
			mode = 'sheet';
			replaceState(`?sheet=${created.id}`, {});
			attachStream(created.id);
		} catch (err) {
			formError = err instanceof Error ? err.message : 'Failed to start generation';
		} finally {
			submitting = false;
		}
	}

	// ---- Animate -------------------------------------------------------------

	const animRunning = $derived(
		Object.values(activeSheet?.animations ?? {}).some((a) => a?.status === 'running')
	);
	const animBusy = $derived(animSubmitting || animRunning);
	const animDoneCount = $derived(
		Object.values(activeSheet?.animations ?? {}).filter((a) => a?.status === 'completed').length
	);

	// Poll while any animation renders (also resumes after reload).
	$effect(() => {
		if (animRunning && activeSheet && !pollTimer) schedulePoll(activeSheet.id);
	});

	function schedulePoll(sheetId: string) {
		pollTimer = setTimeout(async () => {
			pollTimer = null;
			try {
				const fresh = await getSheet(sheetId);
				if (activeSheet?.id !== sheetId) return;
				activeSheet = fresh;
				if (Object.values(fresh.animations ?? {}).some((a) => a?.status === 'running')) {
					schedulePoll(sheetId);
				}
			} catch {
				schedulePoll(sheetId);
			}
		}, 1500);
	}

	async function runAnimations(actions: AnimationAction[]) {
		if (!activeSheet || actions.length === 0 || animBusy) return;
		animSubmitting = true;
		animError = null;
		mode = 'animate';
		const order: AnimationAction[] = ['idle', 'walk', 'run', 'fight', 'jump'];
		animFocus = { action: order.find((a) => actions.includes(a))!, seq: (animFocus?.seq ?? 0) + 1 };
		try {
			activeSheet = await createAnimations(activeSheet.id, {
				actions,
				frames: animFrames,
				...(animFps ? { fps: animFps } : {})
			});
		} catch (err) {
			animError = err instanceof Error ? err.message : 'Animate failed';
		} finally {
			animSubmitting = false;
		}
	}

	function setMode(next: Mode) {
		mode = next;
		if (activeSheet) {
			replaceState(`?sheet=${activeSheet.id}${next === 'animate' ? '&tab=animate' : ''}`, {});
		}
	}

	const isRunning = $derived(
		submitting || activeSheet?.status === 'queued' || activeSheet?.status === 'running'
	);
</script>

<svelte:window onpaste={handlePaste} />

<div class="studio">
	<!-- LEFT · COMPOSER -->
	<aside class="card composer">
		<div class="composer-head">
			<span class="eyebrow mono">Composer</span>
			<div class="mode-tabs" role="tablist" aria-label="Composer mode">
				<button
					type="button"
					role="tab"
					aria-selected={mode === 'sheet'}
					class:on={mode === 'sheet'}
					onclick={() => setMode('sheet')}
				>
					<span class="num mono">1</span> Master Sheet
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={mode === 'animate'}
					class:on={mode === 'animate'}
					onclick={() => setMode('animate')}
				>
					<span class="num mono">2</span> Animate
				</button>
			</div>
		</div>

		{#if mode === 'sheet'}
			<form class="sheet-form" onsubmit={handleGenerate}>
				<div class="fields">
					<div class="field">
						<label for="character-prompt" class="label">Describe your character</label>
						<textarea
							id="character-prompt"
							rows="4"
							bind:value={prompt}
							placeholder={reference
								? 'Optional with a reference, e.g. “make it a pixel-art knight”'
								: 'e.g. a wizard with a green hat and a staff in pixel art'}
							disabled={isRunning}
						></textarea>
						<div class="examples">
							{#each EXAMPLE_PROMPTS as ex (ex.label)}
								<button
									type="button"
									class="example-chip"
									onclick={() => applyExample(ex)}
									disabled={isRunning}
								>
									{ex.label}
								</button>
							{/each}
						</div>
					</div>

					<div class="field">
						<span class="label">Reference image <small class="muted">(optional)</small></span>
						{#if reference}
							<div class="ref-card">
								<img src={reference.dataUrl} alt="Reference" />
								<div class="ref-meta">
									<strong title={reference.name}>{reference.name}</strong>
									<small class="muted mono">{reference.width}×{reference.height}</small>
									<small class="muted">Redrawn as your character in the chosen art style.</small>
								</div>
								<button
									type="button"
									class="ref-remove"
									onclick={() => (reference = null)}
									disabled={isRunning}
									aria-label="Remove reference image"
								>
									<X size={14} />
								</button>
							</div>
						{:else}
							<button
								type="button"
								class="dropzone"
								class:over={dragOver}
								disabled={isRunning}
								onclick={() => fileInput?.click()}
								ondragover={(e) => {
									e.preventDefault();
									dragOver = true;
								}}
								ondragleave={() => (dragOver = false)}
								ondrop={(e) => {
									e.preventDefault();
									dragOver = false;
									useReferenceFile(e.dataTransfer?.files?.[0]);
								}}
							>
								<ImagePlus size={18} />
								<span><b>Drop</b>, <b>paste</b> or <u>browse</u> an image</span>
								<small class="muted">A sketch, photo or existing sprite to base the character on</small>
							</button>
						{/if}
						<input
							bind:this={fileInput}
							type="file"
							accept="image/png,image/jpeg,image/webp,image/gif"
							hidden
							onchange={(e) => {
								useReferenceFile(e.currentTarget.files?.[0]);
								e.currentTarget.value = '';
							}}
						/>
						{#if referenceError}
							<small class="ref-error">{referenceError}</small>
						{/if}
					</div>

					<label class="field">
						<span class="label">Character name <small class="muted">(optional)</small></span>
						<input
							type="text"
							bind:value={characterName}
							placeholder="Inferred from the prompt"
							disabled={isRunning}
						/>
					</label>

					<div class="two">
						<label class="field">
							<span class="label">Art style</span>
							<select bind:value={style} disabled={isRunning}>
								{#each STYLE_OPTIONS as opt (opt.value)}
									<option value={opt.value}>{opt.label}</option>
								{/each}
							</select>
						</label>

						<div class="field">
							<span class="label">Pipeline</span>
							<div class="segmented">
								<button
									type="button"
									class:on={generationMode === 'detailed'}
									onclick={() => (generationMode = 'detailed')}
									disabled={isRunning}
									title="One image per view and expression: best consistency"
								>
									<SlidersHorizontal size={13} /> Detailed
								</button>
								<button
									type="button"
									class:on={generationMode === 'fast'}
									onclick={() => (generationMode = 'fast')}
									disabled={isRunning}
									title="3 image calls in total"
								>
									<Zap size={13} /> Fast
								</button>
							</div>
						</div>
					</div>

					<label class="field">
						<span class="label">Image model</span>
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
						<span class="label">Expressions <small class="muted">({selectedExpressions.length}/6)</small></span>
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
						</div>
						<div class="custom-expr">
							<input
								type="text"
								placeholder="Add an emotion…"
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

					<label class="demo-toggle">
						<input type="checkbox" bind:checked={demoMode} disabled={isRunning} />
						<span>
							<strong>Demo mode</strong>
							<small class="muted">Placeholder art, no OpenRouter calls</small>
						</span>
					</label>

					{#if formError}
						<div class="form-error">{formError}</div>
					{/if}
				</div>

				<div class="footer">
					<button type="submit" class="btn btn-primary go" disabled={isRunning}>
						{#if isRunning}
							<Loader2 size={16} class="spin" /> Generating master sheet…
						{:else}
							<Wand2 size={16} /> Generate master sheet
						{/if}
					</button>
					<small class="muted">
						{generationMode === 'fast' ? '3 image calls' : `${1 + 4 + selectedExpressions.length} image calls`}
						· then animate it in step 2
					</small>
				</div>
			</form>
		{:else}
			<AnimateComposer
				sheet={activeSheet}
				bind:actions={animActions}
				bind:frames={animFrames}
				bind:fps={animFps}
				busy={animBusy}
				error={animError}
				onAnimate={() => runAnimations(animActions)}
			/>
		{/if}
	</aside>

	<!-- RIGHT · OUTPUT -->
	<section class="output">
		{#if activeSheet}
			<div class="card output-head">
				<SheetStatusRail sheet={activeSheet} />
			</div>

			<div class="card output-body">
				<div class="output-tabs" role="tablist" aria-label="Output">
					<button
						type="button"
						role="tab"
						aria-selected={mode === 'sheet'}
						class:on={mode === 'sheet'}
						onclick={() => setMode('sheet')}
					>
						<Layers size={15} /> Master Sheet
						{#if isRunning}<Loader2 size={13} class="spin" />{/if}
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={mode === 'animate'}
						class:on={mode === 'animate'}
						onclick={() => setMode('animate')}
					>
						<Clapperboard size={15} /> Animation
						{#if animRunning}
							<Loader2 size={13} class="spin" />
						{:else if animDoneCount > 0}
							<span class="count mono">{animDoneCount}</span>
						{/if}
					</button>
				</div>

				{#if mode === 'sheet'}
					<div class="sheet-pane">
						<PipelineView sheet={activeSheet} onInspectImage={(img) => (lightbox = img)} />
					</div>
				{:else}
					<AnimationOutput
						sheet={activeSheet}
						busy={animBusy}
						focus={animFocus}
						onReroll={(action) => runAnimations([action])}
						onInspectImage={(img) => (lightbox = img)}
					/>
				{/if}
			</div>
		{:else}
			<div class="card blueprint">
				<div class="blueprint-copy">
					<span class="eyebrow mono">Output</span>
					<h1>One prompt → a consistent character, ready to animate.</h1>
					<p class="muted">
						Describe a character on the left. Spriite builds a master sheet in five stages, then
						turns it into looping animations.
					</p>
				</div>
				<ol class="bp-steps">
					<li>
						<span class="bp-num mono">01</span><strong>Hero character</strong>
						<p class="muted">Canonical full-body render on a clean plate.</p>
					</li>
					<li>
						<span class="bp-num mono">02</span><strong>Colour palette</strong>
						<p class="muted">Locked HEX swatches pulled from the hero.</p>
					</li>
					<li>
						<span class="bp-num mono">03</span><strong>Turnaround</strong>
						<p class="muted">Front, 3/4, side and back with identical proportions.</p>
					</li>
					<li>
						<span class="bp-num mono">04</span><strong>Expressions</strong>
						<p class="muted">Faces anchored to the hero and turnaround.</p>
					</li>
					<li>
						<span class="bp-num mono">05</span><strong>Master sheet</strong>
						<p class="muted">Everything merged into one 2400×1600 PNG + manifest.</p>
					</li>
					<li class="accent">
						<span class="bp-num mono">06</span><strong>Animate</strong>
						<p class="muted">Idle, walk, run, fight and jump as GIFs and spritesheets.</p>
					</li>
				</ol>
				<a href="/docs" class="bp-link mono"><Cpu size={13} /> Prefer code? Use the API</a>
			</div>
		{/if}
	</section>
</div>

<LightboxModal
	src={lightbox?.src ?? null}
	title={lightbox?.title ?? ''}
	subtitle={lightbox?.subtitle}
	onClose={() => (lightbox = null)}
/>

<style>
	.studio {
		display: grid;
		grid-template-columns: minmax(340px, 400px) minmax(0, 1fr);
		align-items: start;
		gap: 1.25rem;
	}

	/* ---------- Composer (left) ---------- */

	.composer {
		position: sticky;
		top: 76px;
		display: flex;
		flex-direction: column;
		max-height: calc(100vh - 92px);
		overflow: hidden;
	}

	.composer-head {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		padding: 1rem 1.2rem 0.95rem;
		border-bottom: 1px solid var(--border);
	}

	.eyebrow {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--primary);
	}

	.mode-tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.3rem;
		padding: 0.25rem;
		border-radius: 10px;
		background: var(--surface-muted);
	}

	.mode-tabs button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		padding: 0.55rem 0.5rem;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.86rem;
		font-weight: 600;
		cursor: pointer;
	}

	.mode-tabs button.on {
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 1px 3px rgba(28, 12, 12, 0.12);
	}

	.num {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 6px;
		background: var(--border);
		color: var(--muted);
		font-size: 0.7rem;
	}

	.mode-tabs button.on .num {
		background: var(--primary);
		color: #ffffff;
	}

	.composer :global(.fields),
	.fields {
		flex: 1;
		overflow-y: auto;
	}

	.sheet-form {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}

	.fields {
		display: flex;
		flex-direction: column;
		gap: 1.05rem;
		padding: 1.1rem 1.2rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		min-width: 0;
	}

	.label {
		font-size: 0.82rem;
		font-weight: 600;
	}

	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.7rem;
	}

	textarea {
		width: 100%;
		resize: vertical;
		font-size: 0.95rem;
		line-height: 1.5;
	}

	select,
	input[type='text'] {
		width: 100%;
		min-width: 0;
	}

	.dropzone {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		width: 100%;
		padding: 0.85rem;
		border: 1.5px dashed var(--border-strong);
		border-radius: 10px;
		background: var(--surface-muted);
		color: var(--text);
		font: inherit;
		font-size: 0.84rem;
		cursor: pointer;
		transition: border-color 0.12s ease, background 0.12s ease;
	}

	.dropzone :global(svg) {
		color: var(--primary);
	}

	.dropzone u {
		color: var(--primary);
		text-decoration: none;
		font-weight: 600;
	}

	.dropzone small {
		font-size: 0.74rem;
	}

	.dropzone:hover:not(:disabled),
	.dropzone.over {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.ref-card {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.5rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-muted);
	}

	.ref-card img {
		width: 64px;
		height: 64px;
		flex-shrink: 0;
		object-fit: contain;
		border-radius: 7px;
		border: 1px solid var(--border);
		background: #ffffff;
		image-rendering: auto;
	}

	.ref-meta {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		line-height: 1.3;
	}

	.ref-meta strong {
		overflow: hidden;
		font-size: 0.84rem;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.ref-meta small {
		font-size: 0.72rem;
	}

	.ref-remove {
		display: inline-flex;
		align-self: flex-start;
		padding: 0.3rem;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
	}

	.ref-remove:hover:not(:disabled) {
		color: var(--primary);
		border-color: var(--primary);
	}

	.ref-error {
		color: var(--danger);
		font-size: 0.78rem;
	}

	.examples {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}

	.example-chip {
		padding: 0.22rem 0.6rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		font-size: 0.74rem;
		font-weight: 500;
		cursor: pointer;
	}

	.example-chip:hover:not(:disabled) {
		border-color: var(--primary);
		color: var(--primary);
	}

	.segmented {
		display: grid;
		grid-template-columns: 1fr 1fr;
		border: 1px solid var(--border);
		border-radius: 9px;
		overflow: hidden;
		background: var(--surface);
	}

	.segmented button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		padding: 0.55rem 0.4rem;
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.segmented button + button {
		border-left: 1px solid var(--border);
	}

	.segmented button.on {
		background: var(--ink);
		color: #ffffff;
	}

	.expr-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}

	.expr-chip {
		padding: 0.28rem 0.65rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		font-size: 0.78rem;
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
		display: flex;
		gap: 0.3rem;
	}

	.custom-expr input {
		padding: 0.4rem 0.6rem;
		font-size: 0.8rem;
	}

	.icon-add {
		padding: 0.35rem 0.6rem;
	}

	.demo-toggle {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--border);
		border-radius: 9px;
		cursor: pointer;
	}

	.demo-toggle input {
		accent-color: var(--primary);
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
		font-size: 0.74rem;
	}

	.form-error {
		padding: 0.65rem 0.85rem;
		border-radius: 9px;
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 0.85rem;
		font-weight: 500;
	}

	.footer {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.95rem 1.2rem;
		border-top: 1px solid var(--border);
		background: var(--surface);
	}

	.go {
		width: 100%;
		padding: 0.8rem 1rem;
		font-size: 0.95rem;
		font-weight: 600;
	}

	.footer small {
		font-size: 0.74rem;
		text-align: center;
	}

	/* ---------- Output (right) ---------- */

	.output {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
	}

	.output-head {
		padding: 0.6rem 0.9rem;
	}

	.output-body {
		overflow: hidden;
	}

	.output-tabs {
		display: flex;
		gap: 0.25rem;
		padding: 0 1rem;
		border-bottom: 1px solid var(--border);
	}

	.output-tabs button {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		margin-bottom: -1px;
		padding: 0.9rem 0.85rem;
		border: 0;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.92rem;
		font-weight: 600;
		cursor: pointer;
	}

	.output-tabs button:hover {
		color: var(--text);
	}

	.output-tabs button.on {
		border-bottom-color: var(--primary);
		color: var(--text);
	}

	.count {
		padding: 0.05rem 0.45rem;
		border-radius: 999px;
		background: var(--primary);
		color: #ffffff;
		font-size: 0.7rem;
	}

	.sheet-pane {
		padding: 1.1rem;
		background: var(--surface-muted);
	}

	.blueprint {
		display: flex;
		flex-direction: column;
		gap: 1.4rem;
		padding: 2rem;
	}

	.blueprint-copy {
		max-width: 640px;
	}

	.blueprint h1 {
		margin-top: 0.6rem;
		font-size: clamp(1.6rem, 2.6vw, 2.2rem);
		line-height: 1.1;
	}

	.blueprint p {
		margin: 0.6rem 0 0;
		font-size: 0.95rem;
		line-height: 1.55;
	}

	.bp-steps {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.7rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.bp-steps li {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.9rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-muted);
	}

	.bp-steps li.accent {
		border-color: rgba(184, 0, 31, 0.3);
		background: var(--primary-soft);
	}

	.bp-num {
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--primary);
	}

	.bp-steps p {
		margin: 0;
		font-size: 0.82rem;
		line-height: 1.45;
	}

	.bp-link {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		align-self: flex-start;
		font-size: 0.8rem;
		font-weight: 600;
	}

	@media (max-width: 1040px) {
		.studio {
			grid-template-columns: 1fr;
		}

		.composer {
			position: static;
			max-height: none;
		}

		.bp-steps {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
