<script lang="ts">
import { PatternsShown } from '#lib/components/composites/index.ts';

let { children, data } = $props();
</script>

{@render children()}
<PatternsShown patterns={data.patternsShown} />
