<script lang="ts">
import { Button, Spinner } from '#lib/components/primitives/index.ts';
import { formatNumber, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import { type CritiquePage, MAX_STARS } from '#lib/tribe/rating.ts';
import { usedTribeFetch } from '../tribe-fetch.ts';
import CritiqueList from './CritiqueList.svelte';
import RatingForm from './RatingForm.svelte';
import StarRow from './StarRow.svelte';

let { seed, actions, opening, refresh }: SeedControlProps = $props();
const tribeFetch = usedTribeFetch();

const headingId = $props.id();
let read = $state<CritiquePage | null>(null);
let isReading = $state(false);
let readFailed = $state(false);
let isRating = $state(false);
let showsCritiques = $state(false);
let announcement = $state('');
let rateButton = $state<HTMLButtonElement | HTMLAnchorElement | null>(null);

const average = $derived(opening.summary?.averageStars ?? null);
const ratingCount = $derived(opening.summary?.ratingCount ?? 0);
const ownStars = $derived(opening.viewer?.stars ?? null);
const own = $derived(read?.critiques.find(({ isOwn }) => isOwn) ?? null);

let reads = 0;
function markLatestRead(): () => boolean {
	reads += 1;
	const mine = reads;
	return () => mine === reads;
}

async function readCritiques(cursor: string | null) {
	const isLatest = markLatestRead();
	isReading = true;
	readFailed = false;
	try {
		const query = new URLSearchParams({ seedType: seed.type, seedId: seed.id, ...(cursor && { cursor }) });
		const response = await tribeFetch(`/api/tribe/critiques?${query}`);
		if (!response.ok) throw new Error(`critiques answered ${response.status}`);
		const { data } = (await response.json()) as { data: CritiquePage };
		if (!isLatest()) return;
		const known = cursor ? (read?.critiques ?? []) : [];
		const added = data.critiques.filter(({ ratingId }) => !known.some((critique) => critique.ratingId === ratingId));
		read = { critiques: [...known, ...added], nextCursor: data.nextCursor };
	} catch {
		if (isLatest()) readFailed = true;
	} finally {
		if (isLatest()) isReading = false;
	}
}

async function readAgain() {
	await refresh();
	await readCritiques(null);
}

function toggleRating() {
	announcement = '';
	isRating = !isRating;
	if (isRating && ownStars !== null && !read && !isReading) void readCritiques(null);
}

function toggleCritiques() {
	showsCritiques = !showsCritiques;
	if (showsCritiques && !read && !isReading) void readCritiques(null);
}

function stopRating() {
	isRating = false;
	rateButton?.focus();
}

async function onchanged(outcome: 'saved' | 'withdrawn') {
	read = null;
	markLatestRead();
	isReading = false;
	await refresh().catch(() => {});
	if (showsCritiques) void readCritiques(null);
	stopRating();
	announcement = outcome === 'saved' ? m.tribe_rating_saved() : m.tribe_rating_withdrawn();
}

function returnHere(event: MouseEvent) {
	if (event.currentTarget instanceof HTMLAnchorElement)
		event.currentTarget.search = `?returnTo=${encodeURIComponent(location.pathname)}`;
}
</script>

{#snippet readProblem()}
	<div class="flex flex-wrap items-center gap-2" role="alert">
		<p class="m-0 text-fluid-sm text-error">{m.tribe_rating_read_failed()}</p>
		<Button size="sm" variant="outline" icon="i-lucide-rotate-cw" onclick={() => readCritiques(read?.nextCursor ?? null)}>
			{m.tribe_retry()}
		</Button>
	</div>
{/snippet}

<section class="flex flex-col gap-3" aria-labelledby={headingId}>
	<h3 id={headingId} class="m-0 text-fluid-base font-semibold">{m.tribe_rating_title()}</h3>

	{#if average === null}
		<p class="m-0 text-fluid-sm text-muted">{m.tribe_rating_none()}</p>
	{:else}
		<p class="m-0 flex flex-wrap items-center gap-2 text-fluid-sm">
			<StarRow stars={average} />
			<span>
				{m.tribe_rating_stars({
					stars: formatNumber(average, getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
					max: MAX_STARS,
				})}
				·
				{m.tribe_rating_count({ count: ratingCount })}
			</span>
		</p>
	{/if}

	<div class="flex flex-wrap gap-2">
			{#if opening.viewer}
				<Button bind:ref={rateButton} type="button" size="sm" variant="outline" icon="i-lucide-star" aria-expanded={isRating} onclick={toggleRating}>
					{ownStars === null ? m.tribe_rating_rate() : m.tribe_rating_change({ stars: m.tribe_rating_stars({ stars: ownStars, max: MAX_STARS }) })}
				</Button>
			{:else}
				<Button href={localizeHref('/auth/login')} onclick={returnHere} size="sm" variant="outline" icon="i-lucide-log-in">
					{m.tribe_rating_sign_in()}
				</Button>
			{/if}
			{#if ratingCount > 0}
				<Button
					type="button"
					size="sm"
					variant="ghost"
					icon={showsCritiques ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'}
					aria-expanded={showsCritiques}
					onclick={toggleCritiques}
				>
					{m.tribe_rating_critiques()}
				</Button>
			{/if}
	</div>

	{#if isRating && (ownStars === null || read)}
		<RatingForm {seed} stars={ownStars} {own} {onchanged} oncancel={stopRating} />
	{/if}

	<p class="m-0 text-fluid-sm text-muted" class:sr-only={!announcement} role="status">{announcement}</p>

	{#if showsCritiques && read}
		{#if read.critiques.length > 0}
			<CritiqueList critiques={read.critiques} {seed} isReportable={actions.includes('reporting')} refresh={readAgain} />
		{:else}
			<p class="m-0 text-fluid-sm text-muted">{m.tribe_rating_no_critiques()}</p>
		{/if}
	{/if}

	{#if isReading}
		<Spinner />
	{:else if readFailed}
		{@render readProblem()}
	{:else if showsCritiques && read?.nextCursor}
		<Button type="button" size="sm" variant="outline" icon="i-lucide-plus" onclick={() => readCritiques(read?.nextCursor ?? null)}>
			{m.tribe_rating_more()}
		</Button>
	{/if}
</section>
