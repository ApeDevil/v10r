<script lang="ts">
import SupplyDesk from '#lib/components/desk/supply/SupplyDesk.svelte';
import { EAGER_MODULES } from '#lib/components/desk/supply/supply-modules-eager.ts';

const loadInspector = () =>
	import('#lib/components/showcases/supply/RecordedSupplyInspector.svelte').then((m) => m.default);
</script>

<SupplyDesk variant="eager" modules={EAGER_MODULES} {loadInspector} />
