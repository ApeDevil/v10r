<script lang="ts">
import type { ToggleablePart } from '#lib/3d/customization.ts';
import { Toggle } from '#lib/components/primitives/toggle/index.ts';

interface Props {
	parts: ToggleablePart[];
	visibility: Record<string, boolean>;
	ontoggle: (partId: string, visible: boolean) => void;
}

let { parts, visibility, ontoggle }: Props = $props();
</script>

<fieldset class="toggle-list">
	<legend class="toggle-label">Parts</legend>
	<div class="toggle-items">
		{#each parts as part (part.id)}
			{@const visible = visibility[part.id] ?? part.defaultVisible}
			<Toggle class="toggle-item" bind:pressed={() => visible, (pressed) => ontoggle(part.id, pressed)}>
				<span
					class={visible ? 'i-lucide-eye' : 'i-lucide-eye-off'}
					aria-hidden="true"
				></span>
				<span>{part.label}</span>
			</Toggle>
		{/each}
	</div>
</fieldset>

<style>
	.toggle-list {
		border: none;
		padding: 0;
		margin: 0;
	}

	.toggle-label {
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-fg);
		margin-bottom: var(--spacing-2);
	}

	.toggle-items {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	/* A part row: soft surface, muted while hidden, full colour while shown. */
	.toggle-items :global(.toggle-item[data-state]) {
		justify-content: flex-start;
		gap: var(--spacing-2);
		height: auto;
		padding: var(--spacing-2) var(--spacing-3);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--color-fg) 5%, transparent);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		font-weight: inherit;
		transition: background var(--duration-fast), color var(--duration-fast);
	}

	.toggle-items :global(.toggle-item[data-state]:hover) {
		background: color-mix(in srgb, var(--color-fg) 10%, transparent);
	}

	.toggle-items :global(.toggle-item[data-state='on']) {
		color: var(--color-fg);
	}

	.toggle-items :global(.toggle-item[data-state]:focus-visible) {
		box-shadow: none;
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
</style>
