<script lang="ts">
import { ShowcaseHead } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import SupplyInspector from '#lib/components/showcases/supply/SupplyInspector.svelte';
import { SUPPLY_FIXTURES } from '#lib/showcases/supply/supply-fixtures.ts';

let { data } = $props();
</script>

<PageContainer width="wide" class="py-7">
	<ShowcaseHead compact />
	<SupplyInspector fixtures={SUPPLY_FIXTURES} words={data.words} locale={data.inspectorLocale} />
</PageContainer>
