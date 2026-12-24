<script lang="ts">
import '../_sections/discipline-plate.css';
import '../_sections/home-gateways.css';
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();
</script>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={data.title}
		description={data.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: data.title }]}
	>
		<Button href={data.docsLink} variant="ghost" size="sm">
			<span class="i-lucide-book-open mr-2 text-icon-sm" aria-hidden="true"></span>
			{m.showcase_docs_button()}
		</Button>
	</PageHeader>

	<div class="disciplines">{@html data.disciplines}</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	.disciplines :global(.home-disciplines) {
		padding-inline: 0;
	}
</style>
