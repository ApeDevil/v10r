<script lang="ts">
import type { PartDef } from '#lib/3d/parts.ts';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import PartPhotoGallery from './PartPhotoGallery.svelte';

interface Props {
	/** The selected part shown here */
	part: PartDef;
	/** Link to the customizer page (shown when the part hints at customization) */
	customizeHref?: string;
	/** Close the details (deselects the part) */
	onclose: () => void;
}

let { part, customizeHref, onclose }: Props = $props();
</script>

<!-- Non-modal on purpose: the 3D scene stays orbitable and other parts stay
     clickable while the details are open (a modal drawer would scrim the canvas). -->
<aside class="part-details" aria-label="{part.label} details">
	<div class="details-header">
		<h2>{part.label}</h2>
		<IconButton size="xs" class="close-btn" icon="i-lucide-x h-4 w-4" label="Close part details" onclick={onclose} />
	</div>

	<div class="details-body" aria-live="polite">
		<p>{part.description}</p>

		{#if part.photos?.length}
			<PartPhotoGallery photos={part.photos} partLabel={part.label} />
		{/if}

		{#if part.customizeHint && customizeHref}
			<a class="customize-link" href={customizeHref}>
				<span class="i-lucide-sliders-horizontal h-4 w-4" aria-hidden="true"></span>
				<span>Customize colours</span>
			</a>
		{/if}
	</div>
</aside>

<style>
	.part-details {
		position: absolute;
		top: var(--spacing-5);
		right: var(--spacing-5);
		bottom: var(--spacing-5);
		z-index: 2;
		display: flex;
		flex-direction: column;
		width: min(21rem, calc(100vw - 2 * var(--spacing-5)));
		background: color-mix(in srgb, var(--color-bg) 88%, transparent);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		pointer-events: auto;
		animation: details-in var(--duration-normal) ease-out;
	}

	@keyframes details-in {
		from {
			opacity: 0;
			transform: translateX(var(--spacing-4));
		}
		to {
			opacity: 1;
			transform: translateX(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.part-details {
			animation: none;
		}
	}

	.details-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		padding: var(--spacing-3) var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
	}

	.details-header h2 {
		margin: 0;
		font-size: var(--text-fluid-lg);
		font-weight: 600;
		color: var(--color-fg);
	}

	/* Over the frosted card: no tint, dimmed until hovered. */
	.details-header :global(.close-btn) {
		border-radius: var(--radius-sm);
		opacity: 0.7;
		transition: opacity var(--duration-fast);
	}

	.details-header :global(.close-btn:hover:not(:disabled)) {
		opacity: 1;
		background: none;
	}

	.details-header :global(.close-btn:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.details-body {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		padding: var(--spacing-4);
		overflow-y: auto;
		color: var(--color-fg);
		font-size: var(--text-fluid-sm);
		line-height: 1.6;
	}

	.details-body p {
		margin: 0;
	}

	.customize-link {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-2);
		align-self: flex-start;
		color: var(--color-primary);
		text-decoration: none;
		font-weight: 500;
	}

	.customize-link:hover {
		text-decoration: underline;
	}

	/* Bottom sheet on small viewports */
	@media (max-width: 767px) {
		.part-details {
			top: auto;
			left: var(--spacing-3);
			right: var(--spacing-3);
			bottom: var(--spacing-3);
			width: auto;
			max-height: 55svh;
		}

		@keyframes details-in {
			from {
				opacity: 0;
				transform: translateY(var(--spacing-4));
			}
			to {
				opacity: 1;
				transform: translateY(0);
			}
		}
	}
</style>
