<!--
@component
SelectableCard — a choice shown as a card: a palette, a preset, a font, a scenario. Pressing it
selects it; the selected card says so with `aria-pressed` and a primary border.

- `look="card"` (default): bordered surface card.
- `look="plain"`: no chrome, for a choice inside a row that draws its own (the row's actions sit
  beside it, never inside the button).
- The content is the accessible name, so it must read as one (name first, description after).
- Native button behaviour is kept: `type` defaults to `button`; `disabled` blocks the choice.
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLButtonAttributes } from 'svelte/elements';
import { cn } from '#lib/utils/cn.ts';

interface Props extends Omit<HTMLButtonAttributes, 'class' | 'children' | 'aria-pressed'> {
	selected: boolean;
	look?: 'card' | 'plain';
	class?: string;
	children: Snippet;
}

let { selected, look = 'card', class: className, children, type = 'button', ...rest }: Props = $props();
</script>

<button {type} class={cn('selectable-card', `selectable-card-${look}`, selected && 'selected', className)} aria-pressed={selected} {...rest}>
	{@render children()}
</button>

<style>
	.selectable-card {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		min-width: 0;
		text-align: left;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.selectable-card:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.selectable-card:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.selectable-card-card {
		padding: var(--spacing-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--surface-1);
		transition:
			border-color var(--duration-fast),
			background var(--duration-fast);
	}

	.selectable-card-card:hover:not(:disabled) {
		border-color: var(--color-primary-dim);
		background: var(--color-subtle);
	}

	.selectable-card-card.selected {
		--color-muted: var(--color-on-primary-container);
		border-color: var(--color-primary);
		background: var(--color-primary-container);
	}

	.selectable-card-plain {
		gap: 0.125rem;
		padding: 0;
		border: none;
		background: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.selectable-card-card {
			transition: none;
		}
	}
</style>
