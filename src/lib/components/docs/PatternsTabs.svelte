<script lang="ts">
import { NavTab } from '#lib/components/composites/index.ts';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import * as m from '#lib/paraglide/messages.js';

const tabs = DOCS_SECTIONS.map(({ href, icon, title }) => ({ href, icon, label: title() }));
</script>

<div class="patterns-tabs">
	<NavTab {tabs} ariaLabel={m.nav_patterns()} />
</div>

<style>
	.patterns-tabs {
		margin-bottom: var(--spacing-6);
	}
</style>
