<script lang="ts">
	import { Check, Copy } from '@lucide/svelte';

	interface Tab {
		id: string;
		label: string;
		code: string;
	}

	let {
		tabs,
		label = ''
	}: {
		tabs: Tab[];
		label?: string;
	} = $props();

	let activeId = $state(tabs[0]?.id ?? '');
	let copied = $state(false);

	const activeTab = $derived(tabs.find((t) => t.id === activeId) ?? tabs[0]);

	async function copyCode() {
		if (!activeTab) return;
		await navigator.clipboard.writeText(activeTab.code);
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
</script>

<div class="code-shell">
	<div class="code-head">
		<div class="tabs">
			{#each tabs as tab (tab.id)}
				<button
					type="button"
					class="tab"
					class:active={activeTab?.id === tab.id}
					onclick={() => (activeId = tab.id)}
				>
					{tab.label}
				</button>
			{/each}
			{#if label && tabs.length === 1}
				<span class="label mono">{label}</span>
			{/if}
		</div>
		<button type="button" class="copy-btn" onclick={copyCode}>
			{#if copied}
				<Check size={14} /> Copied
			{:else}
				<Copy size={14} /> Copy
			{/if}
		</button>
	</div>
	<pre><code>{activeTab?.code ?? ''}</code></pre>
</div>

<style>
	.code-shell {
		border-radius: 11px;
		overflow: hidden;
		border: 1px solid #242d29;
		background: #111614;
	}

	.code-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.45rem 0.75rem;
		background: #18201d;
		border-bottom: 1px solid #242d29;
	}

	.tabs {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}

	.tab {
		padding: 0.3rem 0.65rem;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: #93a39b;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
	}

	.tab.active {
		background: rgba(15, 157, 104, 0.2);
		color: #6ee7b7;
	}

	.label {
		font-size: 0.74rem;
		color: #8b9c94;
		margin-left: 0.4rem;
	}

	.copy-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.25rem 0.55rem;
		border: 1px solid #2d3a34;
		border-radius: 6px;
		background: #1d2622;
		color: #d6e2dc;
		font-size: 0.75rem;
		cursor: pointer;
	}

	.copy-btn:hover {
		background: #27332e;
	}

	pre {
		border-radius: 0;
		margin: 0;
	}
</style>
