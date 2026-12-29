<script lang="ts">
import { Card, EmptyState } from '#lib/components/composites/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import FollowButton from '#lib/components/tribe/follow/FollowButton.svelte';

let { data } = $props();
</script>

<Card>
	{#snippet header()}
		<h2 class="text-fluid-lg font-semibold">{data.title}</h2>
	{/snippet}
	<p class="intro">{data.copy.intro}</p>

	{#if data.tribes.length === 0}
		<EmptyState icon="i-lucide-users" title={data.copy.emptyTitle} description={data.copy.emptyBody} />
	{:else}
		<ul class="tribes">
			{#each data.tribes as tribe (`${tribe.seed.type}:${tribe.seed.id}`)}
				<li class="tribe">
					<div class="tribe-info">
						<p class="tribe-name">
							{#if tribe.link}
								<a href={tribe.link.href}><bdi>{tribe.link.title}</bdi></a>
							{:else}
								<span class="withheld">{data.copy.withheld}</span>
							{/if}
							{#if tribe.hasNews}<Badge>{data.copy.news}</Badge>{/if}
						</p>
						<p class="dates">{tribe.dates}</p>
					</div>
					{#if tribe.isFollowing || tribe.canFollow}
						<FollowButton
							seed={tribe.seed}
							isFollowing={tribe.isFollowing}
							canFollow={tribe.canFollow}
							seedTitle={tribe.link?.title}
						/>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.newestHref || data.olderHref}
		<div class="pages">
			{#if data.newestHref}
				<Button href={data.newestHref} variant="outline" size="sm" icon="i-lucide-arrow-left">{data.copy.newest}</Button>
			{/if}
			{#if data.olderHref}
				<Button href={data.olderHref} variant="outline" size="sm" icon="i-lucide-arrow-right">{data.copy.older}</Button>
			{/if}
		</div>
	{/if}
</Card>

<style>
	.intro {
		margin: 0 0 var(--spacing-4);
		color: var(--color-muted);
	}

	.tribes {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.tribe {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		padding: var(--spacing-3);
		border-radius: var(--radius-sm);
	}

	.tribe:nth-child(odd) {
		background: var(--color-subtle);
	}

	.tribe-info {
		flex: 1 1 14rem;
		min-width: 0;
	}

	.tribe-name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		margin: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.withheld {
		font-weight: 400;
		color: var(--color-muted);
	}

	.dates {
		margin: var(--spacing-1) 0 0;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.pages {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-top: var(--spacing-4);
	}
</style>
