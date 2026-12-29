<script lang="ts">
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import FollowButton from './FollowButton.svelte';

let { seed, opening, refresh }: SeedControlProps = $props();
</script>

{#if opening.viewer}
	<FollowButton {seed} isFollowing={opening.viewer.isFollowing} onchanged={refresh} />
{/if}
