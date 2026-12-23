<script lang="ts">
import SupplyDesk from '#lib/components/desk/supply/SupplyDesk.svelte';
import { ADAPTIVE_MODULES } from '#lib/components/desk/supply/supply-modules-adaptive.ts';

const loadInspector = () =>
	import('#lib/components/showcases/supply/RecordedSupplyInspector.svelte').then((m) => m.default);
</script>

<SupplyDesk variant="adaptive" modules={ADAPTIVE_MODULES} {loadInspector} />
