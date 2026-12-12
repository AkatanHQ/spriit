<script lang="ts">
	import { Download, ExternalLink, X } from '@lucide/svelte';

	let {
		src,
		title,
		subtitle = '',
		onClose
	}: {
		src: string | null;
		title: string;
		subtitle?: string;
		onClose: () => void;
	} = $props();

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') onClose();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if src}
	<div
		class="backdrop"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
		onkeydown={handleKeydown}
	>
		<div class="modal">
			<header>
				<div>
					<strong>{title}</strong>
					{#if subtitle}
						<small class="muted">{subtitle}</small>
					{/if}
				</div>
				<div class="actions">
					<a class="btn" href={src} download>
						<Download size={14} /> Download PNG
					</a>
					<a class="btn" href={src} target="_blank" rel="noreferrer">
						<ExternalLink size={14} /> Open Raw
					</a>
					<button type="button" class="btn" onclick={onClose} aria-label="Close">
						<X size={15} />
					</button>
				</div>
			</header>
			<div class="frame">
				<img {src} alt={title} />
			</div>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
		background: rgba(12, 16, 14, 0.78);
		backdrop-filter: blur(4px);
	}

	.modal {
		display: flex;
		flex-direction: column;
		max-width: min(1280px, 95vw);
		max-height: 92vh;
		width: 100%;
		border-radius: 14px;
		overflow: hidden;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: 0 28px 80px rgba(0, 0, 0, 0.45);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.85rem 1.15rem;
		border-bottom: 1px solid var(--border);
	}

	header strong {
		display: block;
		font-size: 0.98rem;
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 0.45rem;
	}

	.frame {
		flex: 1;
		overflow: auto;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.25rem;
		background: #eef1ee;
	}

	img {
		max-width: 100%;
		max-height: 78vh;
		object-fit: contain;
		border-radius: 8px;
		background: #ffffff;
		box-shadow: 0 6px 24px rgba(17, 22, 20, 0.12);
	}
</style>
