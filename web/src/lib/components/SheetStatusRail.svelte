<script lang="ts">
	import { AlertCircle, CheckCircle2, ChevronDown, Loader2 } from '@lucide/svelte';
	import type { MasterSheet } from '$lib/types';

	let { sheet }: { sheet: MasterSheet } = $props();

	let expanded = $state(false);
	const doneCount = $derived(sheet.steps.filter((s) => s.status === 'completed').length);

	function formatDuration(ms: number | null): string {
		if (ms === null) return '';
		if (ms < 1000) return `${ms}ms`;
		return `${(ms / 1000).toFixed(1)}s`;
	}
</script>

<div class="rail">
	<div class="bar">
		<h2 title={sheet.prompt}>{sheet.character_name}</h2>
		<span
			class="pill"
			class:green={sheet.status === 'completed'}
			class:warn={sheet.status === 'running' || sheet.status === 'queued'}
			class:danger={sheet.status === 'failed'}
		>
			{#if sheet.status === 'running' || sheet.status === 'queued'}
				<Loader2 size={12} class="spin" /> Generating
			{:else if sheet.status === 'completed'}
				<CheckCircle2 size={12} /> Ready
			{:else}
				<AlertCircle size={12} /> Failed
			{/if}
		</span>
		{#if sheet.demo_mode}
			<span class="pill warn">Demo</span>
		{/if}

		<ol class="mini-steps" aria-label="Pipeline progress: {doneCount} of {sheet.steps.length} steps done">
			{#each sheet.steps as step, i (step.id)}
				<li
					class="mini st-{step.status}"
					title="{step.title} · {step.status}{step.duration_ms !== null ? ` · ${formatDuration(step.duration_ms)}` : ''}"
				>
					{#if step.status === 'running'}
						<Loader2 size={11} class="spin" />
					{:else}
						<span class="mono">{i + 1}</span>
					{/if}
				</li>
			{/each}
		</ol>

		<button
			type="button"
			class="details-btn"
			aria-expanded={expanded}
			onclick={() => (expanded = !expanded)}
		>
			Details <span class="chev" class:open={expanded}><ChevronDown size={14} /></span>
		</button>
	</div>

	{#if sheet.error}
		<div class="error-banner">
			<AlertCircle size={15} />
			<span>{sheet.error}</span>
		</div>
	{/if}

	{#if expanded}
		<div class="details">
			{#if sheet.prompt}
				<p class="muted prompt-copy">“{sheet.prompt}”</p>
			{/if}
			<div class="meta-pills">
				<span class="pill mono">{sheet.id}</span>
				<span class="pill mono">{sheet.style}</span>
				<span class="pill mono">{sheet.model}</span>
				<span class="pill mono">{sheet.usage.total_images} imgs</span>
				{#if sheet.usage.total_cost_usd > 0}
					<span class="pill mono">${sheet.usage.total_cost_usd.toFixed(4)}</span>
				{/if}
			</div>

			<ol class="step-track">
				{#each sheet.steps as step (step.id)}
					<li
						class="step-chip"
						class:done={step.status === 'completed'}
						class:active={step.status === 'running'}
						class:error={step.status === 'failed'}
						title={step.description}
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
							{:else if step.id === 'animate' && step.status === 'pending'}
								<small>On demand</small>
							{:else}
								<small>{step.status}</small>
							{/if}
						</div>
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</div>

<style>
	.rail {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.bar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.bar h2 {
		min-width: 0;
		overflow: hidden;
		font-size: 1rem;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.bar .pill {
		flex-shrink: 0;
	}

	.mini-steps {
		display: flex;
		align-items: center;
		gap: 3px;
		margin: 0 0 0 auto;
		padding: 0;
		list-style: none;
	}

	.mini {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		background: var(--surface-muted);
		color: var(--muted);
		font-size: 0.68rem;
		font-weight: 700;
	}

	.mini.st-completed {
		background: var(--success-soft);
		color: var(--success);
	}

	.mini.st-running {
		background: var(--primary-soft);
		color: var(--primary);
	}

	.mini.st-failed {
		background: var(--primary);
		color: #ffffff;
	}

	.details-btn {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		gap: 0.2rem;
		margin-left: 0.25rem;
		padding: 0.3rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
	}

	.details-btn:hover {
		color: var(--text);
		border-color: var(--border-strong);
	}

	.chev {
		display: inline-flex;
		transition: transform 0.15s ease;
	}

	.chev.open {
		transform: rotate(180deg);
	}

	.details {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		padding-top: 0.6rem;
		border-top: 1px solid var(--border);
	}




	.prompt-copy {
		margin: 0;
		font-size: 0.88rem;
		max-width: 70ch;
	}

	.meta-pills {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.step-track {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 0.45rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.step-chip {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
		padding: 0.5rem 0.6rem;
		border-radius: 9px;
		border: 1px solid var(--border);
		background: var(--surface);
	}

	.step-chip.active {
		border-color: var(--primary);
		background: var(--primary-soft);
	}

	.step-chip.done {
		border-color: rgba(47, 158, 68, 0.28);
		background: var(--success-soft);
	}

	.step-chip.error {
		border-color: rgba(184, 0, 31, 0.4);
		background: var(--danger-soft);
	}

	.dot {
		display: inline-flex;
		flex-shrink: 0;
		color: var(--muted);
	}

	.step-chip.done .dot {
		color: var(--success);
	}

	.step-chip.active .dot,
	.step-chip.error .dot {
		color: var(--primary);
	}

	.idle-dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--border-strong);
	}

	.step-text {
		min-width: 0;
	}

	.step-text strong {
		display: block;
		font-size: 0.76rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.step-text small {
		color: var(--muted);
		font-size: 0.7rem;
	}

	.error-banner {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.65rem 0.85rem;
		border-radius: 9px;
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 500;
	}

	@media (max-width: 1280px) {
		.step-track {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
</style>
