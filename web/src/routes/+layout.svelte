<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { BookOpen, Grid2x2, KeyRound, Sparkles, X } from '@lucide/svelte';
	import { fetchHealth, getSavedOpenRouterKey, saveOpenRouterKey } from '$lib/api';
	import type { HealthInfo } from '$lib/types';

	let { children } = $props();

	let health = $state<HealthInfo | null>(null);
	let keyModalOpen = $state(false);
	let keyInput = $state('');
	let hasLocalKey = $state(false);

	onMount(async () => {
		const saved = getSavedOpenRouterKey();
		keyInput = saved;
		hasLocalKey = Boolean(saved);
		try {
			health = await fetchHealth();
		} catch {
			health = null;
		}
	});

	function handleSaveKey(event: SubmitEvent) {
		event.preventDefault();
		saveOpenRouterKey(keyInput);
		hasLocalKey = Boolean(keyInput.trim());
		keyModalOpen = false;
	}

	const openRouterReady = $derived(Boolean(health?.openrouter_configured || hasLocalKey));
</script>

<div class="shell">
	<header class="topbar">
		<div class="topbar-inner">
			<a href="/" class="brand">
				<span class="logo-mark" aria-hidden="true">
					<svg width="26" height="26" viewBox="0 0 26 26" fill="none">
						<rect width="26" height="26" rx="7" fill="#B8001F" />
						<rect x="6" y="7" width="5" height="5" rx="1" fill="#FFFFFF" />
						<rect x="15" y="7" width="5" height="5" rx="1" fill="#FFFFFF" />
						<rect x="6" y="15" width="14" height="5" rx="1.5" fill="#F5F5F5" opacity="0.65" />
					</svg>
				</span>
				<span class="brand-text">
					<strong>spriite</strong>
					<small>Master Sheet Studio</small>
				</span>
			</a>

			<nav class="nav">
				<a href="/" class:active={$page.url.pathname === '/'}>
					<Sparkles size={15} /> Studio
				</a>
				<a href="/gallery" class:active={$page.url.pathname === '/gallery'}>
					<Grid2x2 size={15} /> Gallery
				</a>
				<a href="/docs" class:active={$page.url.pathname === '/docs'}>
					<BookOpen size={15} /> API Docs
				</a>
			</nav>

			<div class="right-controls">
				<button
					type="button"
					class="key-status"
					class:ready={openRouterReady}
					onclick={() => (keyModalOpen = true)}
				>
					<KeyRound size={14} />
					{#if health?.openrouter_configured}
						<span>OpenRouter · .env Active</span>
					{:else if hasLocalKey}
						<span>OpenRouter · Key Saved</span>
					{:else}
						<span>Set OpenRouter Key</span>
					{/if}
				</button>
			</div>
		</div>
	</header>

	<main class="main" class:wide={$page.url.pathname === '/'}>
		{@render children()}
	</main>
</div>

{#if keyModalOpen}
	<div
		class="modal-backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) keyModalOpen = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') keyModalOpen = false;
		}}
	>
		<div class="card modal-card">
			<div class="modal-head">
				<h3>OpenRouter API Key</h3>
				<button type="button" class="icon-close" onclick={() => (keyModalOpen = false)}>
					<X size={16} />
				</button>
			</div>
			<p class="muted">
				Spriite calls <code>POST https://openrouter.ai/api/v1/images</code> to generate your Hero
				Character, 4-Angle Turnaround, and Core Expressions. Paste your key below (stored locally in
				this browser and forwarded via <code>X-OpenRouter-Key</code>), or set
				<code>OPENROUTER_API_KEY</code> in your server <code>.env</code>.
			</p>
			<form onsubmit={handleSaveKey} class="key-form">
				<label>
					<span>OpenRouter Key</span>
					<input
						type="password"
						placeholder="sk-or-v1-..."
						bind:value={keyInput}
						autocomplete="off"
					/>
				</label>
				<div class="key-actions">
					{#if hasLocalKey}
						<button
							type="button"
							class="btn btn-danger"
							onclick={() => {
								keyInput = '';
								saveOpenRouterKey('');
								hasLocalKey = false;
							}}
						>
							Clear Browser Key
						</button>
					{/if}
					<button type="submit" class="btn btn-primary">Save Key</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<style>
	.shell {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
	}

	.topbar {
		position: sticky;
		top: 0;
		z-index: 30;
		background: rgba(255, 255, 255, 0.92);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--border);
	}

	.topbar-inner {
		max-width: 1680px;
		margin: 0 auto;
		padding: 0.7rem 1.5rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
		color: var(--text);
	}

	.logo-mark {
		display: inline-flex;
	}

	.brand-text {
		display: flex;
		flex-direction: column;
		line-height: 1.1;
	}

	.brand-text strong {
		font-family: 'Space Grotesk', sans-serif;
		font-size: 1.15rem;
		letter-spacing: -0.03em;
	}

	.brand-text small {
		font-size: 0.7rem;
		color: var(--muted);
	}

	.nav {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}

	.nav a {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.85rem;
		border-radius: 8px;
		color: var(--muted);
		font-weight: 500;
	}

	.nav a:hover {
		background: var(--surface-muted);
		color: var(--text);
	}

	.nav a.active {
		background: var(--primary-soft);
		color: var(--primary);
		font-weight: 600;
	}

	.key-status {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.8rem;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
	}

	.key-status.ready {
		border-color: rgba(47, 158, 68, 0.35);
		background: var(--success-soft);
		color: var(--success);
	}

	.main {
		flex: 1;
		width: 100%;
		max-width: 1320px;
		margin: 0 auto;
		padding: 1.65rem 1.5rem 3.5rem;
	}

	.main.wide {
		max-width: 1680px;
		padding-top: 1.25rem;
	}

	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
		background: rgba(28, 12, 12, 0.55);
	}

	.modal-card {
		width: min(480px, 100%);
		padding: 1.25rem 1.35rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.modal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.icon-close {
		border: 0;
		background: transparent;
		cursor: pointer;
		color: var(--muted);
		padding: 0.25rem;
	}

	.key-form {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.key-form label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-weight: 500;
	}

	.key-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}

	@media (max-width: 720px) {
		.topbar-inner {
			flex-wrap: wrap;
		}
	}
</style>
