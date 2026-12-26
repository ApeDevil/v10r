<script lang="ts">
import type { Snippet } from 'svelte';
import { ShowcaseLayout } from '#lib/components/composites/index.ts';

let { children }: { children: Snippet } = $props();
</script>

<ShowcaseLayout width="wide" containerClass="pt-7" compact>
	{@render children()}
</ShowcaseLayout>
