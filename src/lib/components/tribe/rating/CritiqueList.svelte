<script lang="ts">
import { Badge } from '#lib/components/primitives/index.ts';
import { formatDate } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { MAX_STARS, type PublicCritique } from '#lib/tribe/rating.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import ContentReporting from '../reporting/ContentReporting.svelte';
import StarRow from './StarRow.svelte';

interface Props {
	critiques: PublicCritique[];
	seed: TribeSeed;
	isReportable: boolean;
	refresh: () => Promise<void>;
}

let { critiques, seed, isReportable, refresh }: Props = $props();
</script>

<ul class="m-0 flex list-none flex-col gap-4 p-0" aria-label={m.tribe_rating_critiques()}>
	{#each critiques as { ratingId, authorName, isOwn, stars, critique, status, updatedAt } (ratingId)}
		<li class="flex flex-col gap-1">
			<div class="flex flex-wrap items-center gap-2 text-fluid-sm">
				<strong>{authorName}</strong>
				{#if isOwn}<Badge variant="secondary">{m.tribe_rating_own()}</Badge>{/if}
				<StarRow {stars} />
				<span class="sr-only">{m.tribe_rating_stars({ stars, max: MAX_STARS })}</span>
				<time class="text-muted" datetime={updatedAt}>{formatDate(new Date(updatedAt), getLocale())}</time>
				{#if isReportable}
					<ContentReporting {seed} target={{ kind: 'critique', ratingId }} {isOwn} {status} {refresh} />
				{/if}
			</div>
			{#if status !== 'visible'}
				<p class="m-0 text-fluid-xs text-muted">
					{status === 'hidden' ? m.tribe_rating_hidden() : m.tribe_rating_removed()}
				</p>
			{/if}
			{#if critique}<p class="words m-0 text-fluid-sm">{critique}</p>{/if}
		</li>
	{/each}
</ul>

<style>
	.words {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
</style>
