<script lang="ts">
import type { Snippet } from 'svelte';
import { ShowcaseLayout } from '#lib/components/composites/index.ts';

let { children }: { children: Snippet } = $props();
</script>

<ShowcaseLayout>
	{@render children()}
</ShowcaseLayout>
