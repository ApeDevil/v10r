<script lang="ts">
import { patternHref } from '#lib/docs/repository-links.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

let {
	ids,
	locale,
	label = m.studio_patterns_label({}, { locale }),
}: { ids: readonly string[]; locale?: Locale; label?: string } = $props();
</script>

{#if ids.length > 0}
	<p class="patterns">
		<span class="label">{label}</span>
		{#each ids as id, index}
			<a href={localizeHref(patternHref(id), { locale })}>{id}</a>{index < ids.length - 1 ? ', ' : ''}
		{/each}
	</p>
{/if}

<style>
	.patterns {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.label {
		font-weight: 600;
		margin-right: var(--spacing-1);
	}

	a {
		color: var(--color-primary);
		font-family: var(--font-mono);
	}
</style>
