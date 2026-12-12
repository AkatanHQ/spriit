<script lang="ts">
	import {
		AlertCircle,
		ChevronLeft,
		ChevronRight,
		Clapperboard,
		Download,
		Eye,
		Loader2,
		Pause,
		Play,
		RotateCcw
	} from '@lucide/svelte';
	import type { AnimationAction, MasterSheet, SheetAnimation } from '$lib/types';

	let {
		sheet,
		busy,
		focus,
		onReroll,
		onInspectImage
	}: {
		sheet: MasterSheet | null;
		busy: boolean;
		/** Bumped by the page when a run starts, so the player jumps to that action. */
		focus: { action: AnimationAction; seq: number } | null;
		onReroll: (action: AnimationAction) => void;
		onInspectImage: (img: { src: string; title: string; subtitle?: string }) => void;
	} = $props();

	const ORDER: AnimationAction[] = ['idle', 'walk', 'run', 'fight', 'jump'];
	const STAGE_MAX_H = 360;
	const THUMB_H = 84;

	let selected = $state<AnimationAction | null>(null);
	let frame = $state(0);
	let playing = $state(true);

	$effect(() => {
		if (focus) {
			selected = focus.action;
			playing = true;
		}
	});

	const list = $derived(
		ORDER.map((a) => sheet?.animations?.[a]).filter((a): a is SheetAnimation => Boolean(a))
	);
	const current = $derived(list.find((a) => a.action === selected) ?? list[0] ?? null);
	const ready = $derived(
		current?.status === 'completed' && current.spritesheet && current.frame_size ? current : null
	);

	// Fit the stage; pixel art scales by whole numbers so pixels stay crisp.
	const scale = $derived.by(() => {
		if (!ready?.frame_size) return 1;
		const fit = STAGE_MAX_H / ready.frame_size.height;
		return fit >= 1 ? Math.max(1, Math.floor(fit)) : fit;
	});
	const pixelated = $derived(sheet?.style === 'pixel-art');

	// Reset the playhead whenever the shown animation changes (switch or re-roll).
	let lastKey = '';
	$effect(() => {
		const key = `${current?.action}:${ready?.spritesheet?.url ?? ''}`;
		if (key !== lastKey) {
			lastKey = key;
			frame = 0;
		}
	});

	$effect(() => {
		if (!ready || !playing) return;
		const count = ready.frames;
		const id = setInterval(() => {
			frame = (frame + 1) % count;
		}, 1000 / ready.fps);
		return () => clearInterval(id);
	});

	function step(delta: number) {
		if (!ready) return;
		playing = false;
		frame = (frame + delta + ready.frames) % ready.frames;
	}

	function frameStyle(anim: SheetAnimation, index: number, height: number): string {
		const fs = anim.frame_size!;
		const s = height / fs.height;
		const w = fs.width * s;
		return [
			`width:${w}px`,
			`height:${height}px`,
			`background-image:url("${anim.spritesheet!.url}")`,
			`background-size:${w * anim.frames}px ${height}px`,
			`background-position:${-index * w}px 0`
		].join(';');
	}

	async function downloadFrame() {
		if (!ready?.spritesheet || !ready.frame_size) return;
		const img = new Image();
		img.src = ready.spritesheet.url;
		await img.decode();
		const { width, height } = ready.frame_size;
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		canvas.getContext('2d')!.drawImage(img, frame * width, 0, width, height, 0, 0, width, height);
		const url = canvas.toDataURL('image/png');
		const a = document.createElement('a');
		a.href = url;
		a.download = `${sheet?.id}-${ready.action}-frame-${frame + 1}.png`;
		a.click();
	}
</script>

{#if !sheet || sheet.status !== 'completed'}
	<div class="empty">
		<Clapperboard size={26} />
		<strong>Animation unlocks after the master sheet</strong>
		<p class="muted">
			Generate a master sheet first. Animate uses it as the reference, so every frame keeps the same
			character.
		</p>
	</div>
{:else if list.length === 0}
	<div class="empty">
		<Clapperboard size={26} />
		<strong>No animations yet</strong>
		<p class="muted">
			Pick actions and a frame count in the composer on the left, then press <b>Animate</b>.
		</p>
	</div>
{:else}
	<div class="anim">
		<div class="action-tabs" role="tablist" aria-label="Animations">
			{#each list as anim (anim.action)}
				<button
					type="button"
					role="tab"
					aria-selected={current?.action === anim.action}
					class:on={current?.action === anim.action}
					onclick={() => {
						selected = anim.action;
						playing = true;
					}}
				>
					{#if anim.status === 'running'}
						<Loader2 size={13} class="spin" />
					{:else if anim.status === 'failed'}
						<AlertCircle size={13} />
					{:else if anim.gif}
						<img src={anim.gif.url} alt="" class="tab-thumb" class:pixelated />
					{/if}
					<span>{anim.label}</span>
				</button>
			{/each}
			{#if ready}
				<span class="tab-meta mono">
					{ready.frames} frames · {ready.frame_size?.width}×{ready.frame_size?.height} · {ready.fps} fps
				</span>
			{/if}
		</div>

		<div class="stage">
			{#if ready}
				<div
					class="sprite"
					class:pixelated
					style={frameStyle(ready, frame, ready.frame_size!.height * scale)}
					role="img"
					aria-label="{ready.label} frame {frame + 1}"
				></div>
			{:else if current?.status === 'running'}
				<div class="stage-msg">
					<Loader2 size={26} class="spin" />
					<strong>Drawing {current.frames} frames of {current.label.toLowerCase()}…</strong>
					<span class="muted">One image generation, then slicing and alignment. Usually 20–60s.</span>
				</div>
			{:else}
				<div class="stage-msg failed">
					<AlertCircle size={24} />
					<strong>{current?.label} failed</strong>
					<span>{current?.error ?? 'Unknown error'}</span>
				</div>
			{/if}
		</div>

		{#if ready}
			<div class="transport">
				<button type="button" class="tbtn" onclick={() => step(-1)} aria-label="Previous frame">
					<ChevronLeft size={18} />
				</button>
				<button
					type="button"
					class="tbtn play"
					onclick={() => (playing = !playing)}
					aria-label={playing ? 'Pause' : 'Play'}
				>
					{#if playing}<Pause size={18} />{:else}<Play size={18} />{/if}
				</button>
				<button type="button" class="tbtn" onclick={() => step(1)} aria-label="Next frame">
					<ChevronRight size={18} />
				</button>
				<span class="frame-count mono">Frame {frame + 1} / {ready.frames}</span>
			</div>

			<div class="filmstrip">
				{#each Array.from({ length: ready.frames }, (_, i) => i) as i (i)}
					<button
						type="button"
						class="thumb"
						class:on={frame === i}
						onclick={() => {
							playing = false;
							frame = i;
						}}
						aria-label="Show frame {i + 1}"
					>
						<span class="thumb-img" class:pixelated style={frameStyle(ready, i, THUMB_H)}></span>
						<small class="mono">{i + 1}</small>
					</button>
				{/each}
			</div>
		{/if}

		<div class="exports">
			{#if ready?.gif}
				<a class="btn btn-primary" href={ready.gif.url} download="{sheet.id}-{ready.action}.gif">
					<Download size={14} /> Animated GIF
				</a>
			{/if}
			{#if ready?.spritesheet}
				<a
					class="btn"
					href={ready.spritesheet.url}
					download="{sheet.id}-{ready.action}-spritesheet.png"
				>
					<Download size={14} /> Spritesheet PNG
				</a>
				<button type="button" class="btn" onclick={downloadFrame}>
					<Download size={14} /> This frame
				</button>
			{/if}
			<span class="spacer"></span>
			{#if current?.source}
				<button
					type="button"
					class="btn"
					onclick={() =>
						onInspectImage({
							src: current!.source!.url,
							title: `${current!.label} · raw model output`,
							subtitle: current!.source!.prompt
						})}
				>
					<Eye size={14} /> Raw output
				</button>
			{/if}
			{#if current}
				<button
					type="button"
					class="btn"
					disabled={busy}
					onclick={() => onReroll(current!.action)}
					title="Generate this action again with the composer's frame and speed settings"
				>
					<RotateCcw size={14} /> Re-roll
				</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-height: 420px;
		padding: 2rem;
		text-align: center;
		color: var(--muted);
	}

	.empty strong {
		color: var(--text);
		font-size: 1rem;
	}

	.empty p {
		margin: 0;
		max-width: 46ch;
	}

	.anim {
		display: flex;
		flex-direction: column;
	}

	.action-tabs {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		padding: 0.85rem 1.1rem;
		border-bottom: 1px solid var(--border);
	}

	.action-tabs button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		height: 2.1rem;
		padding: 0 0.7rem 0 0.35rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 0.84rem;
		font-weight: 600;
		cursor: pointer;
	}

	.action-tabs button.on {
		border-color: var(--ink);
		background: var(--ink);
		color: #ffffff;
	}

	.tab-thumb {
		width: 26px;
		height: 26px;
		object-fit: contain;
		border-radius: 5px;
		background: #ffffff;
	}

	.tab-meta {
		margin-left: auto;
		font-size: 0.74rem;
		color: var(--muted);
	}

	.stage {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 420px;
		padding: 1.5rem;
		background-color: #f5f5f5;
		background-image:
			linear-gradient(45deg, #ece9e6 25%, transparent 25%),
			linear-gradient(-45deg, #ece9e6 25%, transparent 25%),
			linear-gradient(45deg, transparent 75%, #ece9e6 75%),
			linear-gradient(-45deg, transparent 75%, #ece9e6 75%);
		background-size: 22px 22px;
		background-position:
			0 0,
			0 11px,
			11px -11px,
			-11px 0;
	}

	.sprite {
		background-repeat: no-repeat;
		border-radius: 6px;
		box-shadow: 0 10px 30px rgba(28, 12, 12, 0.12);
	}

	.pixelated {
		image-rendering: pixelated;
	}

	.stage-msg {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.45rem;
		max-width: 52ch;
		padding: 1.5rem;
		border-radius: 12px;
		background: var(--surface);
		box-shadow: var(--shadow);
		text-align: center;
		font-size: 0.86rem;
	}

	.stage-msg.failed {
		color: var(--danger);
	}

	.transport {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.8rem 1rem;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}

	.tbtn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.5rem;
		height: 2.5rem;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}

	.tbtn:hover {
		border-color: var(--border-strong);
	}

	.tbtn.play {
		width: 3rem;
		border-color: var(--primary);
		background: var(--primary);
		color: #ffffff;
	}

	.frame-count {
		margin-left: 0.6rem;
		min-width: 7.5rem;
		font-size: 0.8rem;
		color: var(--muted);
	}

	.filmstrip {
		display: flex;
		gap: 0.5rem;
		padding: 0.9rem 1.1rem;
		overflow-x: auto;
		border-bottom: 1px solid var(--border);
	}

	.thumb {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.25rem;
		flex-shrink: 0;
		padding: 0.3rem;
		border: 2px solid transparent;
		border-radius: 9px;
		background: var(--surface-muted);
		cursor: pointer;
	}

	.thumb.on {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.thumb-img {
		display: block;
		background-repeat: no-repeat;
		background-color: #ffffff;
		border-radius: 5px;
	}

	.thumb small {
		font-size: 0.68rem;
		color: var(--muted);
	}

	.thumb.on small {
		color: var(--primary);
		font-weight: 700;
	}

	.exports {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
		padding: 0.9rem 1.1rem;
	}

	.spacer {
		flex: 1;
	}
</style>
