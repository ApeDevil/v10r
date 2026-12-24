<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import Skeleton from './Skeleton.svelte';

interface Props {
	size?: 'sm' | 'md' | 'lg';
	class?: string;
}

let { size = 'md', class: className }: Props = $props();

const dimensions = $derived(
	{
		sm: '32px',
		md: '48px',
		lg: '64px',
	}[size],
);
</script>

<div role="status" aria-label={m.primitives_skeleton_avatar()}>
	<Skeleton
		width={dimensions}
		height={dimensions}
		rounded="full"
		class="skeleton-avatar {className || ''}"
	/>
</div>

<style>
	:global(.skeleton-avatar) {
		flex-shrink: 0;
	}
</style>
