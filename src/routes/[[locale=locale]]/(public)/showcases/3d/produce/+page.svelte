<script lang="ts">
import { Alert } from '#lib/components/composites/index.ts';
import { BackLink, ShowcaseHead } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';
import ProduceEditor from './_components/ProduceEditor.svelte';
</script>

<div class="page">
	<ShowcaseHead />

	<Alert variant="info" title={m.showcase_3d_produce_scope_title()} description={m.showcase_3d_produce_scope_body()} />

	<ProduceEditor />

	<BackLink href="/showcases/3d" label={m.showcase_3d_breadcrumb()} />
</div>

<style>
	.page {
		width: 100%;
		box-sizing: border-box;
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}
</style>
