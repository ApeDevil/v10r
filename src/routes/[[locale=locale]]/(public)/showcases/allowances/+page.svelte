<script lang="ts">
import { onMount } from 'svelte';
import { Card, ShowcaseHead } from '#lib/components/composites/index.ts';
import { PageContainer, Stack } from '#lib/components/layout/index.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

/** Works on documents in this tab's memory, so it is drawn in the browser only. */
let AllowancesDemo = $state.raw<typeof import('#lib/components/workspace/AllowancesDemo.svelte').default | null>(null);

onMount(async () => {
	AllowancesDemo = (await import('#lib/components/workspace/AllowancesDemo.svelte')).default;
});
</script>

<PageContainer class="py-7">
	<ShowcaseHead />

	<Stack gap="6">
		<Card id="allowances-example">
			{#snippet header()}
				<h2 class="text-fluid-lg font-semibold">{m.workspace_controls_allowances_heading()}</h2>
			{/snippet}
			<p>{m.workspace_controls_allowances_text()}</p>
			{#if AllowancesDemo}<AllowancesDemo locale={getLocale()} />{/if}
		</Card>
	</Stack>
</PageContainer>

<style>
	p {
		margin: 0 0 var(--spacing-4);
	}
</style>
