<script lang="ts" module>
export interface Breadcrumb {
	label: string;
	href?: string;
}
</script>

<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

let { breadcrumbs }: { breadcrumbs: Breadcrumb[] } = $props();
</script>

<nav class="breadcrumbs" aria-label={m.primitives_breadcrumb_label()}>
	<ol>
		{#each breadcrumbs as breadcrumb, i}
			{@const last = i === breadcrumbs.length - 1}
			<li>
				{#if breadcrumb.href && !last}
					<a href={localizeHref(breadcrumb.href)}>{breadcrumb.label}</a>
				{:else}
					<span aria-current={last ? 'page' : undefined}>{breadcrumb.label}</span>
				{/if}
				{#if !last}
					<span class="separator" aria-hidden="true">/</span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>

<style>
	.breadcrumbs ol {
		display: flex;
		flex-wrap: wrap;
		list-style: none;
		margin: 0;
		padding: 0;
		gap: var(--spacing-2);
	}

	.breadcrumbs li {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-sm);
	}

	.breadcrumbs a {
		color: var(--color-primary);
		transition: color var(--duration-fast);
	}

	.breadcrumbs a:hover {
		color: var(--color-primary-hover);
	}

	.breadcrumbs a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.breadcrumbs li > span {
		color: var(--color-muted);
		font-weight: 500;
	}

	.separator {
		color: var(--color-muted);
		user-select: none;
	}
</style>
