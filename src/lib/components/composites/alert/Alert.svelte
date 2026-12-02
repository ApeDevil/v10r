<script lang="ts">
import type { Snippet } from 'svelte';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	variant?: 'info' | 'success' | 'warning' | 'error';
	title?: string;
	description?: string;
	children?: Snippet;
	closable?: boolean;
	onclose?: () => void;
	class?: string;
}

let { variant = 'info', title, description, children, closable = false, onclose, class: className }: Props = $props();

let visible = $state(true);

const iconClasses = {
	info: 'i-lucide-info',
	success: 'i-lucide-check-circle',
	warning: 'i-lucide-alert-triangle',
	error: 'i-lucide-x-circle',
};

function handleClose() {
	visible = false;
	onclose?.();
}
</script>

{#if visible}
	<div
		class={cn('alert', `alert-${variant}`, className)}
		role="alert"
	>
		<span class={cn(iconClasses[variant], 'alert-icon')} ></span>

		<div class="alert-content">
			{#if title}
				<h5 class="alert-title">{title}</h5>
			{/if}

			{#if description}
				<p class="alert-description">{description}</p>
			{/if}

			{#if children}
				<div class="alert-body">
					{@render children()}
				</div>
			{/if}
		</div>

		{#if closable}
			<IconButton
				onclick={handleClose}
				size="xs"
				class="alert-close"
				icon="i-lucide-x alert-close-icon"
				label={m.composites_alert_close()}
			/>
		{/if}
	</div>
{/if}

<style>
	.alert {
		position: relative;
		display: flex;
		gap: var(--spacing-3);
		border-radius: var(--radius-lg);
		border: 1px solid;
		padding: var(--spacing-4);
	}

	.alert-icon {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
	}

	.alert-content {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		flex: 1;
	}

	.alert-title {
		font-weight: 600;
		margin: 0;
	}

	.alert-description {
		font-size: var(--text-fluid-sm);
		opacity: 0.9;
		margin: 0;
	}

	.alert-body {
		padding-top: var(--spacing-1);
	}

	/* The close action takes the variant's text colour, dimmed until hovered. */
	.alert :global(.alert-close) {
		opacity: 0.7;
		color: inherit;
		border-radius: var(--radius-sm);
	}

	.alert :global(.alert-close:hover:not(:disabled)) {
		opacity: 1;
		color: inherit;
	}

	.alert :global(.alert-close-icon) {
		width: 1rem;
		height: 1rem;
		display: block;
	}

	/* Variant: info */
	.alert-info {
		border-color: var(--color-info);
		background: var(--color-info-bg);
		color: var(--color-info-fg);
	}

	/* Variant: success */
	.alert-success {
		border-color: var(--color-success);
		background: var(--color-success-bg);
		color: var(--color-success-fg);
	}

	/* Variant: warning */
	.alert-warning {
		border-color: var(--color-warning);
		background: var(--color-warning-bg);
		color: var(--color-warning-fg);
	}

	/* Variant: error */
	.alert-error {
		border-color: var(--color-error);
		background: var(--color-error-bg);
		color: var(--color-error-fg);
	}
</style>
