<script lang="ts">
	import {
		AlertCircle,
		CheckCircle2,
		Code2,
		Download,
		Expand,
		Film,
		Layers,
		Loader2,
		Palette,
		Smile,
		Sparkles,
		UserRound
	} from '@lucide/svelte';
	import type { MasterSheet, PipelineStep, TurnaroundAngle } from '$lib/types';
	import AnimateStage from './AnimateStage.svelte';
	import CodeBlock from './CodeBlock.svelte';
	import PaletteBar from './PaletteBar.svelte';

	let {
		sheet,
		onInspectImage,
		onSheetUpdate
	}: {
		sheet: MasterSheet;
		onInspectImage: (img: { src: string; title: string; subtitle?: string }) => void;
		onSheetUpdate: (sheet: MasterSheet) => void;
	} = $props();

	let showManifest = $state(false);

	const turnaroundOrder: Array<{ key: TurnaroundAngle; label: string }> = [
		{ key: 'front', label: '01 · Front' },
		{ key: 'three_quarter', label: '02 · 3/4 View' },
		{ key: 'side', label: '03 · Side Profile' },
		{ key: 'back', label: '04 · Back View' }
	];

	function stepById(id: PipelineStep['id']): PipelineStep | undefined {
		return sheet.steps.find((s) => s.id === id);
	}

	function formatDuration(ms: number | null): string {
		if (ms === null) return '';
		if (ms < 1000) return `${ms}ms`;
		return `${(ms / 1000).toFixed(1)}s`;
	}

	const apiSnippets = $derived([
		{
			id: 'curl',
			label: 'cURL',
			code: `curl -X POST "${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3400'}/v1/sheets" \\
  -H "Content-Type: application/json" \\
  -H "X-OpenRouter-Key: $OPENROUTER_API_KEY" \\
  -d '${JSON.stringify(
		{
			prompt: sheet.prompt,
			character_name: sheet.character_name,
			style: sheet.style,
			model: sheet.model.replace(' (demo)', ''),
			generation_mode: sheet.generation_mode,
			expressions: sheet.requested_expressions,
			wait: true
		},
		null,
		2
	)}'`
		},
		{
			id: 'sdk',
			label: 'TypeScript SDK',
			code: `import { Spriite } from '@spriite/sdk';

const spriite = new Spriite({
  openRouterApiKey: process.env.OPENROUTER_API_KEY,
  baseUrl: '${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3400'}'
});

const sheet = await spriite.sheets.create({
  prompt: ${JSON.stringify(sheet.prompt)},
  style: ${JSON.stringify(sheet.style)},
  expressions: ${JSON.stringify(sheet.requested_expressions)},
  wait: true
});

console.log('Master sheet PNG:', sheet.assets.master_sheet?.url);
console.log('Animation manifest:', sheet.animation_manifest);`
		},
		{
			id: 'manifest',
			label: 'API Response JSON',
			code: JSON.stringify(
				{
					id: sheet.id,
					status: sheet.status,
					character_name: sheet.character_name,
					master_sheet_url: sheet.assets.master_sheet?.url ?? null,
					palette: sheet.assets.palette?.colors.map((c) => ({ hex: c.hex, role: c.role })) ?? [],
					layout_regions: sheet.layout?.regions.length ?? 0,
					animation_manifest: sheet.animation_manifest
				},
				null,
				2
			)
		}
	]);
</script>

<div class="pipeline">
	<!-- Top Pipeline Status Rail -->
	<div class="card rail">
		<div class="rail-head">
			<div class="title-block">
				<div class="title-row">
					<h2>{sheet.character_name}</h2>
					<span
						class="pill"
						class:green={sheet.status === 'completed'}
						class:warn={sheet.status === 'running' || sheet.status === 'queued'}
						class:danger={sheet.status === 'failed'}
					>
						{#if sheet.status === 'running' || sheet.status === 'queued'}
							<Loader2 size={12} class="spin" /> Running Pipeline
						{:else if sheet.status === 'completed'}
							<CheckCircle2 size={12} /> Master Sheet Ready
						{:else}
							<AlertCircle size={12} /> Failed
						{/if}
					</span>
					{#if sheet.demo_mode}
						<span class="pill warn">Demo Preview</span>
					{/if}
				</div>
				<p class="muted prompt-copy">"{sheet.prompt}"</p>
			</div>

			<div class="meta-pills">
				<span class="pill mono">{sheet.id}</span>
				<span class="pill mono">{sheet.style}</span>
				<span class="pill mono">{sheet.usage.total_images} imgs</span>
				{#if sheet.usage.total_cost_usd > 0}
					<span class="pill green mono">${sheet.usage.total_cost_usd.toFixed(4)}</span>
				{/if}
			</div>
		</div>

		<div class="step-track">
			{#each sheet.steps as step (step.id)}
				<div
					class="step-chip"
					class:done={step.status === 'completed'}
					class:active={step.status === 'running'}
					class:error={step.status === 'failed'}
				>
					<span class="dot">
						{#if step.status === 'completed'}
							<CheckCircle2 size={14} />
						{:else if step.status === 'running'}
							<Loader2 size={14} class="spin" />
						{:else if step.status === 'failed'}
							<AlertCircle size={14} />
						{:else}
							<span class="idle-dot"></span>
						{/if}
					</span>
					<div class="step-text">
						<strong>{step.title}</strong>
						{#if step.duration_ms !== null}
							<small class="mono">{formatDuration(step.duration_ms)}</small>
						{:else if step.status === 'running'}
							<small>Generating…</small>
						{:else}
							<small>{step.status}</small>
						{/if}
					</div>
				</div>
			{/each}
		</div>

		{#if sheet.error}
			<div class="error-banner">
				<AlertCircle size={16} />
				<span>{sheet.error}</span>
			</div>
		{/if}
	</div>

	<!-- FINAL MASTER SHEET SPOTLIGHT (surfaces right at top once ready!) -->
	{#if sheet.assets.master_sheet}
		<section class="card master-spotlight">
			<header class="section-head">
				<div class="section-title">
					<span class="step-badge green"><Layers size={15} /></span>
					<div>
						<h3>Final Master Character Sheet</h3>
						<p class="muted">
							All stages merged into one animation-ready 2400×1600 production reference sheet.
						</p>
					</div>
				</div>
				<div class="section-actions">
					<button
						type="button"
						class="btn"
						onclick={() =>
							onInspectImage({
								src: sheet.assets.master_sheet!.url,
								title: `${sheet.character_name} · Master Sheet`,
								subtitle: `${sheet.assets.master_sheet!.width}×${sheet.assets.master_sheet!.height} PNG`
							})}
					>
						<Expand size={14} /> Inspect Full Size
					</button>
					<a
						class="btn btn-primary"
						href={sheet.assets.master_sheet.url}
						download={`${sheet.id}-master-sheet.png`}
					>
						<Download size={14} /> Download Master PNG
					</a>
				</div>
			</header>

			<div class="master-frame">
				<button
					type="button"
					class="image-trigger"
					onclick={() =>
						onInspectImage({
							src: sheet.assets.master_sheet!.url,
							title: `${sheet.character_name} · Master Sheet`,
							subtitle: `${sheet.assets.master_sheet!.width}×${sheet.assets.master_sheet!.height} PNG`
						})}
				>
					<img src={sheet.assets.master_sheet.url} alt="{sheet.character_name} master sheet" />
				</button>
			</div>

			<div class="animation-ready-bar">
				<div class="anim-left">
					<Film size={16} />
					<div>
						<strong>Ready for Consistent Video & Animation Pipelines</strong>
						<p class="muted">
							Pass <code>GET /v1/sheets/{sheet.id}/image</code> or the structured JSON manifest with
							<code>{sheet.layout?.regions.length ?? 0}</code> labeled pixel regions into your video generator.
						</p>
					</div>
				</div>
				<button type="button" class="btn" onclick={() => (showManifest = !showManifest)}>
					<Code2 size={14} /> {showManifest ? 'Hide' : 'View'} API & Manifest
				</button>
			</div>

			{#if showManifest}
				<div class="manifest-drawer">
					<CodeBlock tabs={apiSnippets} />
				</div>
			{/if}
		</section>
	{/if}

	<!-- STAGE 6 · ANIMATE (on demand, once the master sheet exists) -->
	{#if sheet.status === 'completed' && sheet.assets.master_sheet}
		<AnimateStage {sheet} {onSheetUpdate} {onInspectImage} />
	{/if}

	<!-- INTERMEDIATE STEPS WEBVIEW -->
	<div class="stages-header">
		<Sparkles size={16} />
		<h3>Live Pipeline — Intermediate Assets</h3>
		<span class="muted">Each stage feeds its output into the next to lock character identity.</span>
	</div>

	<div class="stage-grid">
		<!-- STEP 1: HERO CHARACTER -->
		<section class="card stage-card">
			<header class="section-head compact">
				<div class="section-title">
					<span class="step-badge"><UserRound size={15} /></span>
					<div>
						<h4>Stage 1 · Canonical Hero Character</h4>
						<p class="muted">Base full-body identity generated from prompt</p>
					</div>
				</div>
				<span
					class="pill"
					class:green={stepById('character')?.status === 'completed'}
					class:warn={stepById('character')?.status === 'running'}
				>
					{stepById('character')?.status ?? 'pending'}
				</span>
			</header>

			<div class="stage-body">
				{#if sheet.assets.character}
					<button
						type="button"
						class="asset-tile hero-tile"
						onclick={() =>
							onInspectImage({
								src: sheet.assets.character!.url,
								title: 'Stage 1 · Hero Character',
								subtitle: sheet.assets.character!.prompt
							})}
					>
						<img src={sheet.assets.character.url} alt="Hero character" />
						<span class="tile-caption mono">
							HERO · {sheet.assets.character.width}×{sheet.assets.character.height}
						</span>
					</button>
				{:else if stepById('character')?.status === 'running'}
					<div class="skeleton tall">
						<Loader2 size={24} class="spin" />
						<span>Generating canonical character via OpenRouter…</span>
					</div>
				{:else}
					<div class="skeleton tall">Waiting for pipeline start…</div>
				{/if}
			</div>
		</section>

		<!-- STEP 2: COLOR PALETTE -->
		<section class="card stage-card">
			<header class="section-head compact">
				<div class="section-title">
					<span class="step-badge"><Palette size={15} /></span>
					<div>
						<h4>Stage 2 · Locked Color Palette</h4>
						<p class="muted">Extracted from Stage 1 Hero · injected into Stages 3 & 4</p>
					</div>
				</div>
				<span
					class="pill"
					class:green={stepById('palette')?.status === 'completed'}
					class:warn={stepById('palette')?.status === 'running'}
				>
					{stepById('palette')?.status ?? 'pending'}
				</span>
			</header>

			<div class="stage-body palette-body">
				{#if sheet.assets.palette}
					<PaletteBar colors={sheet.assets.palette.colors} />
					{#if sheet.assets.palette.image}
						<button
							type="button"
							class="palette-strip-btn"
							onclick={() =>
								onInspectImage({
									src: sheet.assets.palette!.image!.url,
									title: 'Stage 2 · Palette Reference Card'
								})}
						>
							<img src={sheet.assets.palette.image.url} alt="Extracted color palette" />
						</button>
					{/if}
				{:else if stepById('palette')?.status === 'running'}
					<div class="skeleton">
						<Loader2 size={20} class="spin" />
						<span>Quantizing dominant character swatches…</span>
					</div>
				{:else}
					<div class="skeleton">Will extract swatches once Stage 1 completes</div>
				{/if}
			</div>
		</section>
	</div>

	<!-- STEP 3: TURNAROUND VIEWS -->
	<section class="card stage-card">
		<header class="section-head compact">
			<div class="section-title">
				<span class="step-badge"><Layers size={15} /></span>
				<div>
					<h4>Stage 3 · Multi-Angle Turnaround (Front / 3/4 / Side / Back)</h4>
					<p class="muted">
						Generated using <strong>Stage 1 Hero Character</strong> as reference image + <strong>Stage 2 Color Palette</strong> lock
					</p>
				</div>
			</div>
			<span
				class="pill"
				class:green={stepById('turnaround')?.status === 'completed'}
				class:warn={stepById('turnaround')?.status === 'running'}
			>
				{stepById('turnaround')?.status ?? 'pending'}
			</span>
		</header>

		<div class="stage-body">
			{#if sheet.generation_mode === 'fast'}
				{#if sheet.assets.turnaround.strip}
					<button
						type="button"
						class="asset-tile wide"
						onclick={() =>
							onInspectImage({
								src: sheet.assets.turnaround.strip!.url,
								title: 'Stage 3 · 4-View Turnaround Sheet'
							})}
					>
						<img src={sheet.assets.turnaround.strip.url} alt="Turnaround sheet" />
						<span class="tile-caption mono">FRONT · 3/4 · SIDE · BACK (FAST MODE)</span>
					</button>
				{:else if stepById('turnaround')?.status === 'running'}
					<div class="skeleton">
						<Loader2 size={22} class="spin" />
						<span>Generating 4-view turnaround sheet from Hero reference…</span>
					</div>
				{:else}
					<div class="skeleton">Waiting for Stage 2 Color Palette…</div>
				{/if}
			{:else}
				<div class="quad-grid">
					{#each turnaroundOrder as view (view.key)}
						{@const asset = sheet.assets.turnaround.views[view.key]}
						{#if asset}
							<button
								type="button"
								class="asset-tile"
								onclick={() =>
									onInspectImage({
										src: asset.url,
										title: `Stage 3 · ${view.label}`,
										subtitle: asset.prompt
									})}
							>
								<img src={asset.url} alt={view.label} />
								<span class="tile-caption mono">{view.label}</span>
							</button>
						{:else}
							<div class="skeleton cell">
								{#if stepById('turnaround')?.status === 'running'}
									<Loader2 size={18} class="spin" />
									<span class="mono">{view.label}</span>
								{:else}
									<span class="mono muted">{view.label}</span>
								{/if}
							</div>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	</section>

	<!-- STEP 4: CORE EXPRESSIONS -->
	<section class="card stage-card">
		<header class="section-head compact">
			<div class="section-title">
				<span class="step-badge"><Smile size={15} /></span>
				<div>
					<h4>Stage 4 · Core Facial Expressions</h4>
					<p class="muted">
						Generated using <strong>BOTH Stage 1 Hero Character + Stage 3 Turnaround Sheet</strong> as dual reference images
					</p>
				</div>
			</div>
			<span
				class="pill"
				class:green={stepById('expressions')?.status === 'completed'}
				class:warn={stepById('expressions')?.status === 'running'}
			>
				{stepById('expressions')?.status ?? 'pending'}
			</span>
		</header>

		<div class="stage-body">
			{#if sheet.generation_mode === 'fast'}
				{#if sheet.assets.expressions.strip}
					<button
						type="button"
						class="asset-tile wide"
						onclick={() =>
							onInspectImage({
								src: sheet.assets.expressions.strip!.url,
								title: 'Stage 4 · Core Expressions Grid'
							})}
					>
						<img src={sheet.assets.expressions.strip.url} alt="Expressions grid" />
						<span class="tile-caption mono">
							{sheet.requested_expressions.map((e) => e.toUpperCase()).join(' · ')} (FAST MODE)
						</span>
					</button>
				{:else if stepById('expressions')?.status === 'running'}
					<div class="skeleton">
						<Loader2 size={22} class="spin" />
						<span>Generating core facial expressions from Hero + Turnaround…</span>
					</div>
				{:else}
					<div class="skeleton">Waiting for Stage 3 Turnaround Views…</div>
				{/if}
			{:else}
				<div class="quad-grid">
					{#each sheet.requested_expressions as expr (expr)}
						{@const asset = sheet.assets.expressions.faces[expr]}
						{#if asset}
							<button
								type="button"
								class="asset-tile square"
								onclick={() =>
									onInspectImage({
										src: asset.url,
										title: `Stage 4 · Expression: ${expr}`,
										subtitle: asset.prompt
									})}
							>
								<img src={asset.url} alt="{expr} expression" />
								<span class="tile-caption mono">{expr.toUpperCase()}</span>
							</button>
						{:else}
							<div class="skeleton cell square">
								{#if stepById('expressions')?.status === 'running'}
									<Loader2 size={18} class="spin" />
									<span class="mono">{expr.toUpperCase()}</span>
								{:else}
									<span class="mono muted">{expr.toUpperCase()}</span>
								{/if}
							</div>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	</section>
</div>

<style>
	.pipeline {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	.rail {
		padding: 1.2rem 1.35rem;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.rail-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1rem;
	}

	.title-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.55rem;
	}

	.prompt-copy {
		margin: 0.3rem 0 0;
		font-size: 0.92rem;
	}

	.meta-pills {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.step-track {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 0.6rem;
	}

	.step-chip {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.6rem 0.7rem;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--bg);
	}

	.step-chip.active {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.step-chip.done {
		border-color: rgba(15, 157, 104, 0.35);
		background: #f2fbf7;
	}

	.step-chip.error {
		border-color: rgba(198, 40, 40, 0.4);
		background: var(--danger-soft);
	}

	.dot {
		display: inline-flex;
		color: var(--muted);
	}

	.step-chip.done .dot,
	.step-chip.active .dot {
		color: var(--primary);
	}

	.step-chip.error .dot {
		color: var(--danger);
	}

	.idle-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--border-strong);
		display: inline-block;
	}

	.step-text {
		min-width: 0;
	}

	.step-text strong {
		display: block;
		font-size: 0.78rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.step-text small {
		color: var(--muted);
		font-size: 0.72rem;
	}

	.error-banner {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.75rem 0.9rem;
		border-radius: 9px;
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 500;
	}

	.master-spotlight {
		overflow: hidden;
		border-color: rgba(15, 157, 104, 0.4);
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.85rem;
		padding: 1rem 1.25rem;
		border-bottom: 1px solid var(--border);
	}

	.section-head.compact {
		padding: 0.85rem 1.15rem;
	}

	.section-title {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.section-title p {
		margin: 0.15rem 0 0;
		font-size: 0.83rem;
	}

	.section-actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.step-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 9px;
		background: var(--surface-muted);
		color: var(--text);
		flex-shrink: 0;
	}

	.step-badge.green {
		background: var(--primary);
		color: #ffffff;
	}

	.master-frame {
		padding: 1.15rem;
		background: #eef1ee;
	}

	.image-trigger {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: zoom-in;
	}

	.image-trigger img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 10px;
		box-shadow: 0 12px 32px rgba(17, 22, 20, 0.12);
	}

	.animation-ready-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1rem;
		padding: 0.95rem 1.25rem;
		border-top: 1px solid var(--border);
		background: #f9fbf9;
	}

	.anim-left {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		color: var(--primary);
	}

	.anim-left strong {
		color: var(--text);
		font-size: 0.9rem;
	}

	.anim-left p {
		margin: 0.2rem 0 0;
		font-size: 0.82rem;
	}

	.manifest-drawer {
		padding: 1rem 1.25rem 1.25rem;
		border-top: 1px solid var(--border);
		background: var(--surface);
	}

	.stages-header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.55rem;
		padding-top: 0.35rem;
		color: var(--primary);
	}

	.stages-header h3 {
		color: var(--text);
		font-size: 1.05rem;
	}

	.stage-grid {
		display: grid;
		grid-template-columns: minmax(260px, 340px) minmax(0, 1fr);
		gap: 1.25rem;
	}

	.stage-body {
		padding: 1rem 1.15rem 1.15rem;
	}

	.palette-body {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.palette-strip-btn {
		display: block;
		width: 100%;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 9px;
		overflow: hidden;
		background: #fff;
		cursor: zoom-in;
	}

	.palette-strip-btn img {
		display: block;
		width: 100%;
		height: auto;
	}

	.quad-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
		gap: 0.85rem;
	}

	.asset-tile {
		display: flex;
		flex-direction: column;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		overflow: hidden;
		background: #ffffff;
		cursor: zoom-in;
		text-align: left;
		transition: border-color 0.14s ease, transform 0.14s ease;
	}

	.asset-tile:hover {
		border-color: var(--primary);
		transform: translateY(-2px);
	}

	.asset-tile img {
		display: block;
		width: 100%;
		aspect-ratio: 3 / 4;
		object-fit: contain;
		background: #ffffff;
	}

	.asset-tile.square img {
		aspect-ratio: 1 / 1;
	}

	.asset-tile.wide img {
		aspect-ratio: 16 / 9;
	}

	.hero-tile img {
		aspect-ratio: 3 / 4;
	}

	.tile-caption {
		padding: 0.5rem 0.7rem;
		border-top: 1px solid var(--border);
		background: #f8faf8;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--text);
	}

	.skeleton {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.55rem;
		min-height: 150px;
		padding: 1.5rem;
		border: 1px dashed var(--border-strong);
		border-radius: 10px;
		background: var(--bg);
		color: var(--muted);
		font-size: 0.85rem;
		text-align: center;
	}

	.skeleton.tall {
		min-height: 310px;
	}

	.skeleton.cell {
		aspect-ratio: 3 / 4;
	}

	.skeleton.cell.square {
		aspect-ratio: 1 / 1;
	}

	:global(.spin) {
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (max-width: 960px) {
		.step-track {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.stage-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
