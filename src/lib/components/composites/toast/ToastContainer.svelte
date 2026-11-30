<script lang="ts">
/**
 * Toast notification container with auto-dismiss and transitions.
 * Position: Fixed top-right (desktop), top-center full-width (mobile)
 * Styled to match Alert variant colors (solid status backgrounds).
 */

import { fly } from 'svelte/transition';
import { Button } from '#lib/components/primitives/button/index.ts';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	class?: string;
}

let { class: className }: Props = $props();

const toast = getToast();

// Limit visible toasts to 5
const visibleToasts = $derived(toast.items.slice(0, 5));

// Toast icon classes
const iconClasses: Record<string, string> = {
	success: 'i-lucide-check-circle',
	error: 'i-lucide-x-circle',
	warning: 'i-lucide-alert-triangle',
	info: 'i-lucide-info',
};
</script>

{#if visibleToasts.length > 0}
	<div class={cn('toast-region', className)} role="region" aria-live="polite" aria-label={m.composites_toast_region_label()}>
		{#each visibleToasts as t (t.id)}
			<div
				class={cn('toast', `toast-${t.type}`)}
				transition:fly={{ x: 300, duration: 250 }}
				role="status"
				aria-atomic="true"
			>
				<span class={cn(iconClasses[t.type], 'toast-icon')}></span>
				<div class="toast-message">{t.message}</div>
				{#if t.action}
					<Button
						size="sm"
						variant="outline"
						onclick={() => {
							t.action?.onclick();
							toast.remove(t.id);
						}}
					>
						{t.action.label}
					</Button>
				{/if}
				<IconButton
					size="md"
					class="toast-close"
					icon="i-lucide-x toast-close-icon"
					label={m.composites_toast_dismiss()}
					onclick={() => toast.remove(t.id)}
				/>
			</div>
		{/each}
	</div>
{/if}

<style>
	.toast-region {
		position: fixed;
		z-index: var(--z-toast);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		pointer-events: none;
		/* Clear the notch/status bar in landscape (0 in regular browsers) */
		top: max(var(--spacing-4), env(safe-area-inset-top));
		left: var(--spacing-4);
		right: var(--spacing-4);
	}

	@media (min-width: 768px) {
		.toast-region {
			top: var(--spacing-4);
			right: var(--spacing-4);
			left: auto;
			max-width: 420px;
		}
	}

	.toast {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		border-radius: var(--radius-lg);
		border: 1px solid;
		pointer-events: auto;
		min-height: 3.5rem;
		box-shadow: var(--shadow-md);
	}

	.toast-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
	}

	.toast-message {
		flex: 1;
		font-size: var(--text-fluid-sm);
		line-height: 1.4;
	}

	/* 44px target on the toast's own colours: no tint, dimmed until hovered. */
	.toast :global(.toast-close) {
		width: 2.75rem;
		height: 2.75rem;
		color: inherit;
		opacity: 0.7;
		border-radius: var(--radius-sm);
	}

	.toast :global(.toast-close:hover:not(:disabled)) {
		opacity: 1;
		color: inherit;
		background: none;
	}

	.toast :global(.toast-close:focus-visible) {
		outline: none;
		box-shadow: 0 0 0 2px currentColor;
	}

	.toast :global(.toast-close-icon) {
		width: 1rem;
		height: 1rem;
		display: block;
	}

	/* ── Variants (matches Alert token pattern) ── */

	.toast-info {
		border-color: var(--color-info);
		background: var(--color-info-bg);
		color: var(--color-info-fg);
	}

	.toast-success {
		border-color: var(--color-success);
		background: var(--color-success-bg);
		color: var(--color-success-fg);
	}

	.toast-warning {
		border-color: var(--color-warning);
		background: var(--color-warning-bg);
		color: var(--color-warning-fg);
	}

	.toast-error {
		border-color: var(--color-error);
		background: var(--color-error-bg);
		color: var(--color-error-fg);
	}
</style>
