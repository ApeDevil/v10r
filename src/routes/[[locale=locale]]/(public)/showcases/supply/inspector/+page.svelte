<script lang="ts">
import { PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import SupplyInspector from '#lib/components/showcases/supply/SupplyInspector.svelte';
import { SUPPLY_FIXTURES } from '#lib/showcases/supply/supply-fixtures.ts';

let { data } = $props();

const page = $derived(data.words.page);
</script>

<PageContainer width="wide" class="py-7">
	<PageHeader
		title={page.title}
		description={page.description}
		breadcrumbs={[{ label: page.home, href: '/' }, { label: page.showcases, href: '/showcases' }, { label: 'Adaptive Feature Supply', href: '/showcases/supply' }, { label: page.title }]}
		compact
	/>
	<SupplyInspector fixtures={SUPPLY_FIXTURES} words={data.words} locale={data.inspectorLocale} />
</PageContainer>
