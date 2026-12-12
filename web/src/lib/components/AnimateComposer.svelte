<script lang="ts">
	import { AlertCircle, Check, Loader2, Sparkles } from '@lucide/svelte';
	import type { AnimationAction, MasterSheet } from '$lib/types';

	let {
		sheet,
		actions = $bindable(),
		frames = $bindable(),
		fps = $bindable(),
		busy,
		error,
		onAnimate
	}: {
		sheet: MasterSheet | null;
		actions: AnimationAction[];
		frames: number;
		fps: number | null;
		busy: boolean;
		error: string | null;
		onAnimate: () => void;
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

	const canAnimate = $derived(sheet?.status === 'completed' && Boolean(sheet.assets.master_sheet));

	function toggle(action: AnimationAction) {
		actions = actions.includes(action) ? actions.filter((a) => a !== action) : [...actions, action];
	}
</script>

<div class="fields">
	{#if !canAnimate}
		<div class="locked">
			{#if sheet && (sheet.status === 'running' || sheet.status === 'queued')}
				<Loader2 size={15} class="spin" /> The master sheet is still generating. Animate unlocks when it's done.
			{:else}
				Generate a master sheet first. Animate uses it as the reference for every frame.
			{/if}
		</div>
	{:else}
		<div class="source">
			{#if sheet?.assets.character}
				<img src={sheet.assets.character.url} alt="" />
			{/if}
			<div>
				<small class="muted">Animating</small>
				<strong>{sheet?.character_name}</strong>
			</div>
		</div>
	{/if}

	<div class="field">
		<span class="label">Actions <small class="muted">({actions.length}/5)</small></span>
		<div class="actions">
			{#each ACTIONS as action (action.id)}
				{@const on = actions.includes(action.id)}
				{@const done = sheet?.animations?.[action.id]?.status === 'completed'}
				<button
					type="button"
					class="action"
					class:on
					aria-pressed={on}
					disabled={busy || !canAnimate}
					onclick={() => toggle(action.id)}
				>
					<span class="check">{#if on}<Check size={12} strokeWidth={3} />{/if}</span>
					<span class="action-text">
						<strong>{action.label}</strong>
						<small>{action.hint}</small>
					</span>
					{#if done}<span class="done-tag mono">done</span>{/if}
				</button>
			{/each}
		</div>
	</div>

	<div class="field">
		<span class="label">Frames</span>
		<div class="segmented" role="radiogroup" aria-label="Frames per animation">
			{#each FRAME_OPTIONS as n (n)}
				<button
					type="button"
					role="radio"
					aria-checked={frames === n}
					class:on={frames === n}
					disabled={busy || !canAnimate}
					onclick={() => (frames = n)}>{n}</button
				>
			{/each}
		</div>
		<small class="hint">Idle/run: 4–8 · Walk: 6–8 · Fight: 8–12</small>
	</div>

	<div class="field">
		<span class="label">Speed (fps)</span>
		<div class="segmented" role="radiogroup" aria-label="Frames per second">
			{#each FPS_OPTIONS as opt (opt.label)}
				<button
					type="button"
					role="radio"
					aria-checked={fps === opt.value}
					class:on={fps === opt.value}
					disabled={busy || !canAnimate}
					onclick={() => (fps = opt.value)}>{opt.label}</button
				>
			{/each}
		</div>
		<small class="hint">Auto picks a speed per action (idle 6 → run 14).</small>
	</div>

	{#if error}
		<div class="error"><AlertCircle size={15} /> {error}</div>
	{/if}
</div>

<div class="footer">
	<button
		type="button"
		class="btn btn-primary go"
		disabled={busy || !canAnimate || actions.length === 0}
		onclick={onAnimate}
	>
		{#if busy}
			<Loader2 size={16} class="spin" /> Animating…
		{:else}
			<Sparkles size={16} /> Animate {actions.length}
			{actions.length === 1 ? 'action' : 'actions'}
		{/if}
	</button>
	<small class="muted">
		One image generation per action{sheet?.demo_mode ? ' · demo mode: free placeholder art' : ''}.
	</small>
</div>

<style>
	.fields {
		display: flex;
		flex-direction: column;
		gap: 1.15rem;
		padding: 1.1rem 1.2rem;
	}

	.locked {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 0.85rem;
		border: 1px dashed var(--border-strong);
		border-radius: 9px;
		background: var(--surface-muted);
		color: var(--muted);
		font-size: 0.84rem;
	}

	.source {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.55rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-muted);
	}

	.source img {
		width: 44px;
		height: 44px;
		object-fit: contain;
		border-radius: 7px;
		background: #ffffff;
		border: 1px solid var(--border);
	}

	.source div {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}

	.source small {
		font-size: 0.72rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.label {
		font-size: 0.82rem;
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.action {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		padding: 0.55rem 0.7rem;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.action.on {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.action:disabled {
		cursor: default;
		opacity: 0.6;
	}

	.check {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		flex-shrink: 0;
		border: 1.5px solid var(--border-strong);
		border-radius: 5px;
		background: var(--surface);
		color: #ffffff;
	}

	.action.on .check {
		border-color: var(--primary);
		background: var(--primary);
	}

	.action-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		line-height: 1.25;
	}

	.action-text strong {
		font-size: 0.86rem;
	}

	.action-text small {
		color: var(--muted);
		font-size: 0.74rem;
	}

	.done-tag {
		padding: 0.1rem 0.4rem;
		border-radius: 999px;
		background: var(--success-soft);
		color: var(--success);
		font-size: 0.66rem;
		font-weight: 700;
	}

	.segmented {
		display: grid;
		grid-auto-columns: minmax(0, 1fr);
		grid-auto-flow: column;
		border: 1px solid var(--border);
		border-radius: 9px;
		overflow: hidden;
		background: var(--surface);
	}

	.segmented button {
		padding: 0.5rem 0.4rem;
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

	.segmented button:disabled {
		cursor: default;
	}

	.hint {
		color: var(--muted);
		font-size: 0.74rem;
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

	.footer {
		position: sticky;
		bottom: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		margin-top: auto;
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
</style>
