<script lang="ts" generics="T">
import type { Snippet } from 'svelte';

interface Props {
	items: T[];
	itemHeight: number;
	height: string;
	label: string;
	key?: (item: T) => string | number;
	row: Snippet<[T, number]>;
}

let { items, itemHeight, height, label, key, row }: Props = $props();
</script>

<div role="listbox" tabindex="0" aria-label={label} style:height style:overflow-y="auto">
	{#each items as item, index (key ? key(item) : index)}
		<div
			role="option"
			aria-selected="false"
			style:height="{itemHeight}px"
			style:content-visibility="auto"
			style:contain-intrinsic-height="{itemHeight}px"
			style:display="flex"
		>
			{@render row(item, index)}
		</div>
	{/each}
</div>
