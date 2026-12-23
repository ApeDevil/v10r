<script lang="ts">
import { PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import SupplyInspector from '#lib/components/showcases/supply/SupplyInspector.svelte';
import { SUPPLY_FIXTURES } from '#lib/showcases/supply/supply-fixtures.ts';
</script>

<PageContainer width="wide" class="py-7">
	<PageHeader
		title="Supply inspector"
		description="What happens to code and data while a person discovers, opens, uses, closes and reopens a Desk panel and its nested tool, drawn from a hand-written supply log in an eager and an adaptive variant."
		breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Showcases', href: '/showcases' }, { label: 'Adaptive Feature Supply', href: '/showcases/supply' }, { label: 'Supply inspector' }]}
		compact
	/>
	<SupplyInspector fixtures={SUPPLY_FIXTURES} />
</PageContainer>
