<script lang="ts">
import SupplyDesk from '#lib/components/desk/supply/SupplyDesk.svelte';
import { EAGER_MODULES } from '#lib/components/desk/supply/supply-modules-eager.ts';
</script>

<SupplyDesk variant="eager" modules={EAGER_MODULES} />
