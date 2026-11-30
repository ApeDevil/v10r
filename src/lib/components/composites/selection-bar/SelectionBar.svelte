<script lang="ts">
import { Button, IconButton } from '#lib/components/primitives/index.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { selectionBarCountVariants, selectionBarVariants } from './selection-bar';
import type { SelectionBarAction } from './types';

interface Props {
	count: number;
	actions: SelectionBarAction[];
	onClear: () => void;
	class?: string;
}

let { count, actions, onClear, class: className }: Props = $props();

// Relative elevation — the floating selection toolbar sits one rung above the page plane.
const s = useSurface();
</script>

{#if count > 0}
	<div
		{...s.attrs}
		class={cn(selectionBarVariants(), className)}
		role="toolbar"
		aria-label="{count} item{count === 1 ? '' : 's'} selected"
	>
		<span class={selectionBarCountVariants()}>
			{count} selected
		</span>

		<span class="bar-divider" aria-hidden="true"></span>

		{#each actions as action}
			<Button
				variant="ghost"
				size="sm"
				class={cn('selection-bar-action gap-2', action.variant === 'destructive' && 'selection-bar-destructive')}
				onclick={action.onclick}
				disabled={action.disabled}
				title={action.label}
			>
				{#if action.icon}
					<span class={cn(action.icon, 'h-4 w-4')} ></span>
				{/if}
				<span class="hidden sm:inline">{action.label}</span>
			</Button>
		{/each}

		<span class="bar-divider" aria-hidden="true"></span>

		<IconButton
			variant="subtle"
			size="xs"
			class="selection-bar-dismiss"
			icon="i-lucide-x h-4 w-4"
			label="Clear selection"
			title="Clear selection"
			onclick={onClear}
		/>
	</div>
{/if}

<style>
	.bar-divider {
		width: 1px;
		height: 1.25rem;
		background: var(--color-border);
		flex-shrink: 0;
	}

	/* Toolbar actions keep the bar's quiet tint on hover. */
	[role='toolbar'] :global(.selection-bar-action:hover:not(:disabled)) {
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}

	[role='toolbar'] :global(.selection-bar-destructive) {
		color: var(--color-error-fg);
	}

	[role='toolbar'] :global(.selection-bar-dismiss) {
		border-radius: var(--radius-full);
	}

	[role='toolbar'] :global(.selection-bar-dismiss:hover:not(:disabled)) {
		color: var(--color-fg);
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}
</style>
