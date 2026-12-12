<script lang="ts">
	import { AlertCircle, Clapperboard, Download, Loader2, RotateCcw, Sparkles } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { createAnimations, getSheet } from '$lib/api';
	import type { AnimationAction, MasterSheet, SheetAnimation } from '$lib/types';

	let {
		sheet,
		onSheetUpdate,
		onInspectImage
	}: {
		sheet: MasterSheet;
		onSheetUpdate: (sheet: MasterSheet) => void;
		onInspectImage: (img: { src: string; title: string; subtitle?: string }) => void;
	} = $props();

	const ACTIONS: Array<{ id: AnimationAction; label: string; hint: string; fps: number }> = [
		{ id: 'idle', label: 'Idle', hint: 'Breathing loop', fps: 6 },
		{ id: 'walk', label: 'Walking', hint: 'Full walk cycle', fps: 10 },
		{ id: 'run', label: 'Running', hint: 'Fast run cycle', fps: 14 },
		{ id: 'fight', label: 'Fighting', hint: 'Attack combo', fps: 12 },
		{ id: 'jump', label: 'Jumping', hint: 'Crouch → air → land', fps: 10 }
	];
	const FRAME_OPTIONS = [4, 6, 8, 12];
	const FPS_OPTIONS: Array<{ value: number | null; label: string }> = [
		{ value: null, label: 'Auto' },
		{ value: 6, label: '6' },
		{ value: 8, label: '8' },
		{ value: 12, label: '12' },
		{ value: 16, label: '16' },
		{ value: 24, label: '24' }
	];

	let selected = $state<AnimationAction[]>(['idle', 'walk', 'run', 'fight', 'jump']);
	let frames = $state(8);
	let fps = $state<number | null>(null);
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let pollTimer: ReturnType<typeof setTimeout> | null = null;

	const animations = $derived(
		ACTIONS.map((a) => sheet.animations?.[a.id]).filter((a): a is SheetAnimation => Boolean(a))
	);
	const anyRunning = $derived(animations.some((a) => a.status === 'running'));
	const busy = $derived(submitting || anyRunning);

	function toggle(action: AnimationAction) {
		selected = selected.includes(action) ? selected.filter((a) => a !== action) : [...selected, action];
	}

	// Poll the sheet while any animation is rendering (also resumes after a page reload).
	$effect(() => {
		if (anyRunning && !pollTimer) schedulePoll();
	});

	function schedulePoll() {
		pollTimer = setTimeout(async () => {
			pollTimer = null;
			try {
				const fresh = await getSheet(sheet.id);
				onSheetUpdate(fresh);
				const stillRunning = Object.values(fresh.animations ?? {}).some((a) => a?.status === 'running');
				if (stillRunning) schedulePoll();
			} catch {
				schedulePoll();
			}
		}, 1500);
	}

	onDestroy(() => {
		if (pollTimer) clearTimeout(pollTimer);
	});

	async function run(actions: AnimationAction[]) {
		if (actions.length === 0 || busy) return;
		submitting = true;
		error = null;
		try {
			const updated = await createAnimations(sheet.id, {
				actions,
				frames,
				...(fps ? { fps } : {})
			});
			onSheetUpdate(updated);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Animate failed';
		} finally {
			submitting = false;
		}
	}
</script>

<section class="card animate-card">
	<header class="head">
		<div class="title">
			<span class="badge"><Clapperboard size={15} /></span>
			<div>
				<h3>Stage 6 · Animate</h3>
				<p class="muted">
					Uses the master sheet as reference to draw each cycle as one sprite strip, then slices it into
					aligned frames and loops them as a GIF.
				</p>
			</div>
		</div>
	</header>

	<div class="controls">
		<div class="control">
			<span class="label">Actions</span>
			<div class="chips">
				{#each ACTIONS as action (action.id)}
					<button
						type="button"
						class="chip"
						class:on={selected.includes(action.id)}
						aria-pressed={selected.includes(action.id)}
						disabled={busy}
						onclick={() => toggle(action.id)}
					>
						<strong>{action.label}</strong>
						<small>{action.hint}</small>
					</button>
				{/each}
			</div>
		</div>

		<div class="row">
			<div class="control">
				<span class="label">Frames</span>
				<div class="segmented" role="radiogroup" aria-label="Frames per animation">
					{#each FRAME_OPTIONS as n (n)}
						<button
							type="button"
							role="radio"
							aria-checked={frames === n}
							class:on={frames === n}
							disabled={busy}
							onclick={() => (frames = n)}>{n}</button
						>
					{/each}
				</div>
			</div>

			<div class="control">
				<span class="label">Speed (fps)</span>
				<div class="segmented" role="radiogroup" aria-label="Frames per second">
					{#each FPS_OPTIONS as opt (opt.label)}
						<button
							type="button"
							role="radio"
							aria-checked={fps === opt.value}
							class:on={fps === opt.value}
							disabled={busy}
							onclick={() => (fps = opt.value)}>{opt.label}</button
						>
					{/each}
				</div>
			</div>

			<button
				type="button"
				class="btn btn-primary go"
				disabled={busy || selected.length === 0}
				onclick={() => run(selected)}
			>
				{#if busy}
					<Loader2 size={15} class="spin" /> Animating…
				{:else}
					<Sparkles size={15} /> Animate {selected.length}
					{selected.length === 1 ? 'action' : 'actions'}
				{/if}
			</button>
		</div>

		<p class="muted note">
			One image generation per action{sheet.demo_mode ? ' (demo mode: free placeholder art)' : ''}. 4–6 frames
			render as one row, 8–12 as two rows.
		</p>

		{#if error}
			<div class="error"><AlertCircle size={15} /> {error}</div>
		{/if}
	</div>

	{#if animations.length > 0}
		<div class="gif-grid">
			{#each animations as anim (anim.action)}
				<article class="gif-card">
					{#if anim.status === 'completed' && anim.gif}
						<button
							type="button"
							class="gif-frame"
							onclick={() =>
								onInspectImage({
									src: anim.gif!.url,
									title: `${sheet.character_name} · ${anim.label}`,
									subtitle: `${anim.frames} frames · ${anim.fps} fps · ${anim.frame_size?.width}×${anim.frame_size?.height}`
								})}
						>
							<img src={anim.gif.url} alt="{anim.label} animation" />
						</button>
					{:else if anim.status === 'running'}
						<div class="gif-frame placeholder">
							<Loader2 size={22} class="spin" />
							<span>Drawing {anim.frames} frames…</span>
						</div>
					{:else}
						<div class="gif-frame placeholder failed">
							<AlertCircle size={20} />
							<span>{anim.error ?? 'Failed'}</span>
						</div>
					{/if}

					<footer>
						<div class="meta">
							<strong>{anim.label}</strong>
							<span class="mono muted">{anim.frames}f · {anim.fps}fps</span>
						</div>
						<div class="actions">
							{#if anim.gif}
								<a class="icon-btn" href={anim.gif.url} download="{sheet.id}-{anim.action}.gif" title="Download GIF">
									<Download size={13} /> GIF
								</a>
							{/if}
							{#if anim.spritesheet}
								<a
									class="icon-btn"
									href={anim.spritesheet.url}
									download="{sheet.id}-{anim.action}-spritesheet.png"
									title="Download sprite strip PNG (equal-width frames)"
								>
									<Download size={13} /> Strip
								</a>
							{/if}
							{#if anim.source}
								<button
									type="button"
									class="icon-btn"
									title="See the raw strip the model drew"
									onclick={() =>
										onInspectImage({
											src: anim.source!.url,
											title: `${anim.label} · raw model output`,
											subtitle: anim.source!.prompt
										})}>Raw</button
								>
							{/if}
							<button
								type="button"
								class="icon-btn"
								title="Re-roll with the current frame and speed settings"
								disabled={busy}
								onclick={() => run([anim.action])}
							>
								<RotateCcw size={13} />
							</button>
						</div>
					</footer>
				</article>
			{/each}
		</div>
	{/if}
</section>

<style>
	.animate-card {
		overflow: hidden;
	}

	.head {
		padding: 1rem 1.25rem;
		border-bottom: 1px solid var(--border);
	}

	.title {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.title h3 {
		margin: 0;
	}

	.title p {
		margin: 0.15rem 0 0;
		font-size: 0.83rem;
		max-width: 62ch;
	}

	.badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.1rem;
		height: 2.1rem;
		border-radius: 9px;
		background: var(--ink);
		color: #ffffff;
		flex-shrink: 0;
	}

	.controls {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.1rem 1.25rem;
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.label {
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--muted);
	}

	.chips {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.chip {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.1rem;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: border-color 0.12s ease, background 0.12s ease;
	}

	.chip small {
		color: var(--muted);
		font-size: 0.74rem;
	}

	.chip.on {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.chip:disabled {
		cursor: default;
		opacity: 0.7;
	}

	.row {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 1.25rem;
	}

	.segmented {
		display: inline-flex;
		border: 1px solid var(--border);
		border-radius: 9px;
		overflow: hidden;
		background: var(--surface);
	}

	.segmented button {
		min-width: 2.6rem;
		padding: 0.45rem 0.7rem;
		border: 0;
		border-right: 1px solid var(--border);
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}

	.segmented button:last-child {
		border-right: 0;
	}

	.segmented button.on {
		background: var(--ink);
		color: #ffffff;
	}

	.go {
		margin-left: auto;
	}

	.note {
		margin: 0;
		font-size: 0.8rem;
	}

	.error {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.6rem 0.8rem;
		border-radius: 9px;
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 0.85rem;
	}

	.gif-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		gap: 0.85rem;
		padding: 0 1.25rem 1.25rem;
	}

	.gif-card {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border);
		border-radius: 10px;
		overflow: hidden;
		background: #ffffff;
	}

	.gif-frame {
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 1 / 1;
		padding: 0.5rem;
		border: 0;
		background: #ffffff;
		cursor: zoom-in;
	}

	.gif-frame img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
	}

	.gif-frame.placeholder {
		flex-direction: column;
		gap: 0.5rem;
		background: var(--bg);
		color: var(--muted);
		font-size: 0.82rem;
		cursor: default;
		text-align: center;
	}

	.gif-frame.failed {
		color: var(--danger);
		background: var(--danger-soft);
		font-size: 0.75rem;
		overflow: auto;
	}

	footer {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.4rem;
		padding: 0.5rem 0.6rem;
		border-top: 1px solid var(--border);
		background: #f8faf8;
	}

	.meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.4rem;
		font-size: 0.82rem;
		line-height: 1.25;
	}

	.meta span {
		font-size: 0.7rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}

	.icon-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.3rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 0.72rem;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}

	.icon-btn:hover:not(:disabled) {
		border-color: var(--primary);
	}

	.icon-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}

	@media (max-width: 760px) {
		.chips {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		.go {
			margin-left: 0;
			width: 100%;
		}
	}
</style>
