<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowUpRight, Download, Plus, Trash2 } from '@lucide/svelte';
	import { deleteSheet, listSheets } from '$lib/api';
	import type { MasterSheet } from '$lib/types';

	let sheets = $state<MasterSheet[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			sheets = await listSheets();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to load gallery';
		} finally {
			loading = false;
		}
	}

	async function handleDelete(id: string) {
		try {
			await deleteSheet(id);
			sheets = sheets.filter((s) => s.id !== id);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Delete failed';
		}
	}

	onMount(load);
</script>

<svelte:head><title>Gallery · Spriite</title></svelte:head>

<div class="gallery-page">
	<header class="page-head">
		<div>
			<h1>Master Sheet Gallery</h1>
			<p class="muted">All generated character master sheets and their intermediate studio assets.</p>
		</div>
		<a href="/" class="btn btn-primary">
			<Plus size={15} /> New Master Sheet
		</a>
	</header>

	{#if error}
		<div class="card empty error">{error}</div>
	{:else if loading}
		<div class="card empty">Loading generated sheets…</div>
	{:else if sheets.length === 0}
		<div class="card empty">
			<p class="muted">No character master sheets yet.</p>
			<a href="/" class="btn btn-primary">Create Your First Character</a>
		</div>
	{:else}
		<div class="cards-grid">
			{#each sheets as sheet (sheet.id)}
				<article class="card sheet-card">
					<a href="/?sheet={sheet.id}" class="thumb">
						{#if sheet.assets.master_sheet}
							<img src={sheet.assets.master_sheet.url} alt={sheet.character_name} />
						{:else if sheet.assets.character}
							<img src={sheet.assets.character.url} alt={sheet.character_name} />
						{:else}
							<div class="placeholder mono">{sheet.status.toUpperCase()}</div>
						{/if}
					</a>

					<div class="sheet-body">
						<div class="top-row">
							<strong>{sheet.character_name}</strong>
							<span
								class="pill"
								class:green={sheet.status === 'completed'}
								class:warn={sheet.status === 'running' || sheet.status === 'queued'}
								class:danger={sheet.status === 'failed'}
							>
								{sheet.status}
							</span>
						</div>
						<p class="muted prompt">{sheet.prompt}</p>

						{#if sheet.assets.palette?.colors.length}
							<div class="dots">
								{#each sheet.assets.palette.colors as c (c.hex)}
									<span class="swatch-dot" style:background={c.hex} title={c.hex}></span>
								{/each}
								<span class="mono small-id">{sheet.style}</span>
							</div>
						{/if}

						<div class="card-actions">
							<a href="/?sheet={sheet.id}" class="btn">
								Inspect Steps <ArrowUpRight size={14} />
							</a>
							{#if sheet.assets.master_sheet}
								<a
									href={sheet.assets.master_sheet.url}
									download={`${sheet.id}-master-sheet.png`}
									class="btn"
									title="Download Master PNG"
								>
									<Download size={14} />
								</a>
							{/if}
							<button
								type="button"
								class="btn btn-danger"
								onclick={() => handleDelete(sheet.id)}
								title="Delete sheet"
							>
								<Trash2 size={14} />
							</button>
						</div>
					</div>
				</article>
			{/each}
		</div>
	{/if}
</div>

<style>
	.gallery-page {
		display: flex;
		flex-direction: column;
		gap: 1.35rem;
	}

	.page-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 1rem;
	}

	.page-head p {
		margin: 0.3rem 0 0;
	}

	.empty {
		padding: 3rem 1.5rem;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.85rem;
	}

	.empty.error {
		color: var(--danger);
	}

	.cards-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
		gap: 1.15rem;
	}

	.sheet-card {
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	.thumb {
		display: block;
		aspect-ratio: 3 / 2;
		background: #f5f5f5;
		border-bottom: 1px solid var(--border);
		overflow: hidden;
	}

	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.placeholder {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--muted);
		font-size: 0.8rem;
	}

	.sheet-body {
		padding: 1rem 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		flex: 1;
	}

	.top-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.prompt {
		margin: 0;
		font-size: 0.84rem;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.dots {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.swatch-dot {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 1px solid rgba(28, 12, 12, 0.15);
	}

	.small-id {
		margin-left: auto;
		font-size: 0.72rem;
		color: var(--muted);
	}

	.card-actions {
		margin-top: auto;
		padding-top: 0.4rem;
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}

	.card-actions a:first-child {
		flex: 1;
	}
</style>
