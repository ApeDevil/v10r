<script lang="ts">
import type { Snippet } from 'svelte';
import { Badge } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Props {
	children: Snippet;
}

let { children }: Props = $props();
</script>

<p class="sample-data-notice">
	<Badge variant="secondary">{m.composites_sample_data_label()}</Badge>
	<span>{@render children()}</span>
</p>

<style>
	.sample-data-notice {
		display: flex;
		align-items: baseline;
		gap: var(--spacing-3);
		margin: 0;
		font-size: var(--text-fluid-sm);
		line-height: 1.5;
		color: var(--color-muted);
	}
</style>
