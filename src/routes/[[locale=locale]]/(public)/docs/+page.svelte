<script lang="ts">
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import * as m from '#lib/paraglide/messages.js';
</script>
<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={m.docs_index_title()}
		description={m.docs_index_description()}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_docs() }]}
	/>

	<nav class="docs-nav">
		{#each DOCS_SECTIONS as section (section.href)}
			<LinkCard href={section.href} icon={section.icon} title={section.title()} description={section.description()} />
		{/each}
	</nav>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	.docs-nav {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: var(--spacing-6);
		margin-bottom: var(--spacing-7);
	}
</style>
