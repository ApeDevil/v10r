<script lang="ts">
import { BRAND_NAME } from '#lib/branding.ts';
import { ErrorDisplay, errorHeading } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getModals } from '#lib/state/modals.svelte.ts';
import { page } from '$app/state';

const modals = getModals();
</script>

<svelte:head>
	<title>{errorHeading(page.status)} - {BRAND_NAME}</title>
</svelte:head>

<ErrorDisplay
	status={page.status}
	message={page.error?.message}
	errorId={page.error?.errorId}
>
	{#if page.status === 404}
		<div class="elsewhere">
			<Button variant="outline" onclick={() => modals.open('quickSearch')}>
				<span class="i-lucide-search mr-2" aria-hidden="true"></span>
				{m.shell_search()}
			</Button>
			<p class="elsewhere-links">
				<a href={localizeHref('/showcases')}>{m.nav_showcases()}</a>
				<a href={localizeHref('/docs/pattern-library')}>{m.docs_section_pattern_library_title()}</a>
				<a href={localizeHref('/docs')}>{m.nav_docs()}</a>
			</p>
		</div>
	{/if}
</ErrorDisplay>

<style>
	.elsewhere {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-4);
	}

	.elsewhere-links {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--spacing-5);
		margin: 0;
	}
</style>
