<script lang="ts">
import type { PostControlProps } from '#lib/tribe/action-control.ts';
import ContentReporting from './ContentReporting.svelte';

let { seed, post, refresh }: PostControlProps = $props();
</script>

<ContentReporting
	{seed}
	target={{ kind: 'post', postId: post.id }}
	isOwn={post.isOwn}
	status={post.status}
	{refresh}
/>
