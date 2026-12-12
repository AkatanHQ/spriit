<script lang="ts">
	import { Check, Copy } from '@lucide/svelte';
	import type { PaletteColor } from '$lib/types';

	let { colors }: { colors: PaletteColor[] } = $props();
	let copiedHex = $state<string | null>(null);

	function contrastText(rgb: [number, number, number]): string {
		const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
		return lum > 0.62 ? '#111614' : '#ffffff';
	}

	async function copyHex(hex: string) {
		await navigator.clipboard.writeText(hex);
		copiedHex = hex;
		setTimeout(() => {
			if (copiedHex === hex) copiedHex = null;
		}, 1200);
	}
</script>

<div class="swatches">
	{#each colors as color (color.hex)}
		<button
			type="button"
			class="swatch"
			onclick={() => copyHex(color.hex)}
			title="Click to copy {color.hex}"
		>
			<div class="chip" style:background={color.hex} style:color={contrastText(color.rgb)}>
				<span class="role mono">{color.role}</span>
				<span class="pct mono">{Math.round(color.ratio * 100)}%</span>
			</div>
			<div class="meta">
				<div class="hex-row">
					<strong class="mono">{color.hex}</strong>
					{#if copiedHex === color.hex}
						<Check size={13} />
					{:else}
						<Copy size={12} class="copy-ico" />
					{/if}
				</div>
				<span class="name">{color.name}</span>
			</div>
		</button>
	{/each}
</div>

<style>
	.swatches {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
		gap: 0.65rem;
	}

	.swatch {
		display: flex;
		flex-direction: column;
		padding: 0.4rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		text-align: left;
		cursor: pointer;
		transition: transform 0.12s ease, border-color 0.12s ease;
	}

	.swatch:hover {
		transform: translateY(-1px);
		border-color: var(--primary);
	}

	.chip {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		height: 70px;
		padding: 0.45rem 0.55rem;
		border-radius: 7px;
	}

	.role {
		font-size: 0.68rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.pct {
		font-size: 0.68rem;
		opacity: 0.85;
	}

	.meta {
		padding: 0.45rem 0.25rem 0.15rem;
	}

	.hex-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 0.82rem;
		color: var(--text);
	}

	.name {
		display: block;
		margin-top: 0.12rem;
		font-size: 0.74rem;
		color: var(--muted);
	}
</style>
