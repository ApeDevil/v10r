<script lang="ts">
/**
 * The Ontology Atlas: the whole pattern ontology, drawn five ways. Strata, Wheel, Plate and
 * Constellation place the same records and relationships on one stage (a change of perspective moves
 * each record to its new place); Anatomy opens one record at `/ontology/<id>`.
 *
 * Drawn from `atlasView`, one file per perspective. The URL is the state, so the perspective, the
 * selected record, the search, the filters and the relationship types drawn each change alone and
 * every picture is a shareable link.
 */
import { BackLink, Breadcrumbs, DisciplineMap, PageHeader } from '#lib/components/composites/index.ts';
import '#lib/components/composites/read-aloud/read-aloud.css';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Button, Input } from '#lib/components/primitives/index.ts';
import AtlasIndex from '#lib/components/viz/atlas/AtlasIndex.svelte';
import AtlasKey from '#lib/components/viz/atlas/AtlasKey.svelte';
import AtlasPerspectives from '#lib/components/viz/atlas/AtlasPerspectives.svelte';
import AtlasStage from '#lib/components/viz/atlas/AtlasStage.svelte';
import { localizeHref } from '#lib/i18n/index.ts';
import { ATLAS_ANSWERED, type AtlasAddress, anatomyHref, atlasHref } from '#lib/ontology/atlas-address.ts';
import { ATLAS_PERSPECTIVE_COOKIE } from '#lib/ontology/atlas-layout.ts';
import { ATLAS_PACE_KEY, type AtlasPace, focusTiers, isAtlasPace, PACE_REACH } from '#lib/ontology/atlas-pace.ts';
import { atlasMatches, atlasReaderState } from '#lib/ontology/atlas-reader-state.ts';
import { type AtlasRecordDetails, recordDetailsOf } from '#lib/ontology/atlas-record-details.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { setCookie } from '#lib/utils/cookies.ts';
import { goto, invalidate, preloadData } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();
const copy = $derived(data.copy);
const term = (text: string) => data.terms[text] ?? text;
const fill = (text: string, values: Record<string, string | number>) =>
	text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));

let intro: HTMLElement | undefined = $state();
let filedOpen = $state(true);
$effect(() => {
	filedOpen = perspective === 'plate' || !matchMedia('(max-width: 640px)').matches;
});
$effect(() => (intro ? attachReadAloud(intro) : undefined));
/**
 * The page's data draws a perspective, and a search when the address asks for one. What else the
 * address names (the selection, the filters, the relationship types drawn) is read from it once
 * the page runs, from the records the data already holds: a file answers it, as it answers the
 * bare address.
 */
let inBrowser = $state(false);
$effect(() => {
	inBrowser = true;
});
const reader = $derived(inBrowser ? atlasReaderState(page.url.searchParams, data.view.options) : null);
const selected = $derived(data.view.atlas.records.find((entry) => entry.id === reader?.id));
/**
 * The summary and what adopting the record builds come with its Anatomy page's data, a file: asked
 * once per record however often it is chosen, and kept by record, so a late answer never names another.
 */
const found = $state<Record<string, Partial<AtlasRecordDetails>>>({});
$effect(() => {
	const id = selected?.id;
	if (id && !(id in found)) {
		found[id] = {};
		preloadData(anatomyHref(id)).then((result) => {
			if (result.type === 'loaded') found[id] = recordDetailsOf(result.data);
		});
	}
});
const known = $derived(selected && found[selected.id]);
/**
 * A file is titled by its perspective; once the page runs, a selected record titles it, as its address
 * did. The layout's brand suffix is kept from the title it drew, so the brand stays out of this chunk.
 */
$effect(() => {
	const { title } = document;
	document.title =
		(selected ? `${selected.title} — ${m.nav_ontology()}` : data.title) + title.slice(title.lastIndexOf(' - '));
});
const chain = $derived(known?.chain ?? []);
const view = $derived.by(() => {
	const filters = reader ? { ...reader.narrowing, q: data.view.filters.q } : data.view.filters;
	return {
		...data.view,
		filters,
		relationshipTypes: reader?.narrowing.rel.length ? reader.narrowing.rel : data.view.relationshipTypes,
		matches: atlasMatches(data.view.atlas.records, filters, data.view.matches),
	};
});
/** A perspective or a search the data was not drawn for: the server draws it. */
$effect(() => {
	const asked = page.url.searchParams.get('perspective');
	if (
		(asked !== view.perspective && view.perspectives.some((entry) => entry.id === asked)) ||
		(page.url.searchParams.get('q') ?? '').slice(0, 200) !== view.filters.q
	)
		invalidate(ATLAS_ANSWERED);
});
/** Anatomy with a record chosen is that record's own address. */
$effect(() => {
	if (view.perspective === 'anatomy' && selected) goto(open(selected.id), { replace: true });
});
/** A record on the stage, or named as the best match, is selected in place; without scripts its link opens its anatomy. */
function choose(event: MouseEvent) {
	const id = (event.target as Element).closest('[data-id]')?.getAttribute('data-id');
	if (!id || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
		return;
	event.preventDefault();
	goto(href({ id }), { reset: false });
}
const allTypes = $derived(view.relationshipTypes.length === view.options.relationshipTypes.length);
const narrowing = $derived({
	q: view.filters.q || null,
	kind: view.filters.kind || null,
	maturity: view.filters.maturity || null,
	group: view.filters.group || null,
	rel: allTypes ? [] : view.relationshipTypes,
});
const titles = $derived(new Map(view.atlas.records.map((record) => [record.id, record.title])));
/**
 * A file cannot set the cookie the server sets for a chosen stage perspective: the page does. The
 * page's own file also answers an address that names its default stage, so the address decides.
 */
$effect(() => {
	if (
		data.staticDelivery &&
		view.layout &&
		(view.chosen || location.search.includes(`perspective=${view.perspective}`))
	)
		setCookie(ATLAS_PERSPECTIVE_COOKIE, view.perspective, { maxAge: 31536000 });
});
const question = $derived(view.perspectives.find((entry) => entry.id === perspective)?.question);

/**
 * The reader's pace: a first look starts at the landmarks, and the reader goes deeper when ready.
 * Kept per device, so a returning reader continues where they left off; never in the URL, so the
 * page stays one file.
 */
let pace = $state<AtlasPace>('landmarks');
let paceRead = false;
$effect(() => {
	const current = pace;
	if (!paceRead) {
		paceRead = true;
		const kept = localStorage.getItem(ATLAS_PACE_KEY);
		if (isAtlasPace(kept)) pace = kept;
		return;
	}
	localStorage.setItem(ATLAS_PACE_KEY, current);
});
/** Without scripts the pace and the filters cannot change: the stage shows everything and offers neither. */
const WITHOUT_SCRIPTS =
	'<style>.pace,.refine{display:none!important}.stage.guided .record,.stage.guided .record .label.far{opacity:1!important}.stage.guided .relationship{opacity:.5!important}.stage.guided .record.landmark .label{font-size:calc(var(--size) * var(--label-scale, 1))!important}</style>';
const PACE_LABEL = $derived<Record<AtlasPace, string>>({
	landmarks: copy.paceLandmarks,
	neighbourhood: copy.paceNeighbourhood,
	everything: copy.paceEverything,
});
const perspective = $derived(view.perspective);
const drawnLinks = $derived(
	view.atlas.relationships.filter((relationship) => view.relationshipTypes.includes(relationship.type)),
);
const touring = $derived(inBrowser && page.url.hash === '#tour' && !selected && !view.matches);
let toured = $state<string | null>(null);
const spot = $derived(selected?.id ?? (touring && titles.has(toured ?? '') ? toured : null));
/** The pace leads while nothing is selected or searched; a selection or a search is a focus of its own. */
const shownPace = $derived(touring ? (toured === 'everything' ? toured : 'landmarks') : pace);
const guided = $derived(!spot && !view.matches && shownPace !== 'everything');
const tiers = $derived(
	spot
		? focusTiers([spot], drawnLinks, 1, chain)
		: guided && shownPace !== 'everything'
			? focusTiers(view.landmarks, drawnLinks, PACE_REACH[shownPace])
			: null,
);
const inFocus = $derived(tiers ? [...tiers.values()].filter((tier) => tier === 'sharp').length : 0);

/** A link that changes only what it names and keeps the rest of the state. */
function href(change: AtlasAddress = {}): string {
	return localizeHref(
		atlasHref({
			// A default perspective stays a default: only the reader's own choice is written into links.
			perspective: view.chosen ? view.perspective : null,
			id: selected?.id ?? null,
			...narrowing,
			...change,
		}),
	);
}
const open = (id: string) => localizeHref(anatomyHref(id, { from: view.stage, ...narrowing }));

/** The relationship types drawn after one is switched on or off; all of them is no narrowing. */
function toggled(type: string): string[] {
	const next = view.options.relationshipTypes.filter((entry) =>
		entry === type ? !view.relationshipTypes.includes(entry) : view.relationshipTypes.includes(entry),
	);
	return next.length === view.options.relationshipTypes.length ? [] : next;
}

const RELATIONSHIP_LABEL = $derived<Record<string, { out: string; in: string }>>({
	builds_on: { out: copy.buildsOnOut, in: copy.buildsOnIn },
	composes: { out: copy.composesOut, in: copy.composesIn },
	specializes: { out: copy.specializesOut, in: copy.specializesIn },
	references: { out: copy.referencesOut, in: copy.referencesIn },
});
</script>

<PageContainer width="wide" class="pt-7">
	<Breadcrumbs breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_foundation(), href: '/foundation' }, { label: m.nav_ontology() }]} />
	<DisciplineMap current="/ontology" />
	<div id="atlas-intro" class="below-tabs" bind:this={intro}>
		<PageHeader
			title={m.nav_ontology()}
			description={data.description}
			compact
		>
			<div class="read-aloud-whole">{@html data.wholeReading}</div>
		</PageHeader>
		{@html data.narrationTemplate}
	</div>

	{#if view.projectionRefused}
		<p class="notice" role="alert">
			{fill(copy.projectionRefused, { reason: view.projectionRefused[0] })}
		</p>
	{/if}
	{#if reader?.id && !selected}
		<p class="notice" role="alert">{fill(copy.unknownRecord, { id: reader.id })}</p>
	{/if}

	{#if data.locale !== baseLocale}<p class="muted mb-4">{copy.englishNote}</p>{/if}
	<div class="opening">
	<div class="controls">
		<AtlasPerspectives
			label={copy.perspectivesAria}
			perspectives={view.perspectives}
			current={perspective}
			hrefOf={(perspective) =>
				perspective === 'anatomy' && selected ? open(selected.id) : href({ perspective })}
		/>
		<form method="get" action={localizeHref('/ontology')} class="search" role="search">
			<label for="atlas-q" class="label">{copy.search}</label>
			<Input id="atlas-q" name="q" type="search" value={view.filters.q} placeholder={copy.searchExample} />
			<Button type="submit" variant="outline" size="sm">{copy.search}</Button>
			{#if view.chosen}<Input type="hidden" name="perspective" value={view.perspective} />{/if}
			{#if selected}<Input type="hidden" name="id" value={selected.id} />{/if}
			{#if view.filters.kind}<Input type="hidden" name="kind" value={view.filters.kind} />{/if}
			{#if view.filters.maturity}<Input type="hidden" name="maturity" value={view.filters.maturity} />{/if}
			{#if view.filters.group}<Input type="hidden" name="group" value={view.filters.group} />{/if}
			{#each narrowing.rel as type (type)}<Input type="hidden" name="rel" value={type} />{/each}
		</form>
	</div>
	<div class="caption" role="presentation" onclick={choose}>
		<p class="question">{question}</p>
		<p class="tally" aria-live="polite">
			{#if view.matches}
				{fill(view.filters.q ? copy.tallyMatch : copy.tallyRemain, {
					matched: view.matches.length,
					records: view.counts.records,
					query: view.filters.q,
				})}
				{#if view.matches.length > 0 && view.matches[0] !== selected?.id}
					{copy.bestMatch}
					<a href={open(view.matches[0])} data-id={view.matches[0]} lang="en">{titles.get(view.matches[0])}</a>.
				{/if}
				<a href={href({ q: null, kind: null, maturity: null, group: null })} data-sveltekit-reset="false">{copy.clear}</a>
			{:else}
				{fill(copy.tally, { records: view.counts.records, free: view.counts.freeStanding })}
			{/if}
		</p>
		{#if view.lexicalNote}<p class="tally" lang="en">{view.lexicalNote}</p>{/if}
	</div>

	<noscript>{@html WITHOUT_SCRIPTS}</noscript>
	{#if view.layout && !selected && !view.matches}
		<div class="pace" class:touring>
			<a class="tour-link" href="#tour">
				<span class="i-lucide-compass" aria-hidden="true"></span> {copy.tourStart}
			</a>
			<div class="pace-choice" role="group" aria-label={copy.paceAria}>
				<span class="label">{copy.paceShow}</span>
				{#each Object.entries(PACE_LABEL) as [id, text] (id)}
					<Button
						size="sm"
						variant={pace === id ? 'default' : 'outline'}
						aria-pressed={pace === id}
						onclick={() => (pace = id as AtlasPace)}>{text}</Button
					>
				{/each}
			</div>
			{#if guided}
				<p class="muted" aria-live="polite">
					{fill(copy.inFocus, { focus: inFocus, records: view.counts.records })}
				</p>
			{/if}
		</div>
	{/if}

	{#if view.layout}
		<div class="atlas" data-perspective={perspective} data-touring={touring || undefined} id="tour">
			{#if touring}
				{#await import('./_components/AtlasTour.svelte') then { default: AtlasTour }}
					<AtlasTour
						bind:focus={toured}
						records={view.atlas.records}
						relationships={view.atlas.relationships}
						landmarks={view.landmarks}
						recordHref={open}
						leaveHref={href()}
						{term}
					/>
				{/await}
			{/if}
			<div class="plate-frame" role="presentation" onclick={choose}>
				<AtlasStage
					records={view.atlas.records}
					relationships={view.atlas.relationships}
					groups={view.atlas.groups.map((group) => group.id)}
					layout={view.layout}
					selected={spot}
					{touring}
					{chain}
					matches={view.matches}
					relationshipTypes={view.relationshipTypes}
					{tiers}
					{guided}
					landmarks={view.landmarks}
					recordHref={open}
					onopen={(id) => goto(open(id))}
					label={fill(copy.stageAria, {
						perspective: data.terms[perspective] ?? perspective,
						records: view.counts.records,
						relationships: view.counts.relationships,
					})}
					words={copy}
					{term}
				/>
			</div>

			{#if selected}
				{@const group = view.atlas.groups.find((entry) => entry.id === selected.group)}
				<aside class="card" aria-label={copy.selectedAria}>
					<header>
						<p class="eyebrow">{group?.title} › {group?.categories.find((category) => category.id === selected.category)?.title}</p>
						<h2 lang="en">{selected.title}</h2>
						<p class="badges">
							<Badge variant="outline">{term(selected.kind)}</Badge>
							<Badge variant="secondary">{term(selected.tier)}</Badge>
							<span title={copy.maturityOrigin}>{term(selected.maturity)}</span>
						</p>
						<a class="close" href={href({ id: null })} aria-label={copy.selectionClear} data-sveltekit-reset="false">
							<span class="i-lucide-x" aria-hidden="true"></span>
						</a>
					</header>
					<p class="summary" lang="en">{known?.summary}</p>
					<p class="actions">
						<Button href={open(selected.id)} size="sm">{copy.openAnatomy}</Button>
						<Button href="/docs/pattern-library/{selected.id}" size="sm" variant="outline">{copy.patternPage}</Button>
					</p>
					{#if !view.atlas.relationships.some((relationship) => relationship.from === selected.id || relationship.to === selected.id)}
						<p class="muted">{copy.standsAlone}</p>
					{/if}
					{#each view.options.relationshipTypes as type (type)}
						{@const out = view.atlas.relationships.filter((relationship) => relationship.from === selected.id && relationship.type === type)}
						{@const arriving = view.atlas.relationships.filter((relationship) => relationship.to === selected.id && relationship.type === type)}
						{#if out.length > 0}
							<h3>{RELATIONSHIP_LABEL[type].out} ({out.length})</h3>
							<ul>
								{#each out as relationship (relationship.to)}
									<li>
										<a href={href({ id: relationship.to })} data-sveltekit-reset="false" lang="en">{titles.get(relationship.to) ?? relationship.to}</a>
										{#if relationship.level}<span class="muted">{term(relationship.level)}{relationship.when ? fill(copy.condition, { condition: relationship.when }) : ''}</span>{/if}
										{#if relationship.inheritedFrom}<span class="muted">{fill(copy.inherited, { record: relationship.inheritedFrom })}</span>{/if}
									</li>
								{/each}
							</ul>
						{/if}
						{#if arriving.length > 0}
							<h3>{RELATIONSHIP_LABEL[type].in} ({arriving.length})</h3>
							<ul>
								{#each arriving as relationship (relationship.from)}
									<li>
										<a href={href({ id: relationship.from })} data-sveltekit-reset="false" lang="en">{titles.get(relationship.from) ?? relationship.from}</a>
										{#if relationship.level}<span class="muted">{term(relationship.level)}</span>{/if}
									</li>
								{/each}
							</ul>
						{/if}
					{/each}
					{#if chain.length > 0}
						<p class="muted">{fill(chain.length === 1 ? copy.chainOne : copy.chainMany, { count: chain.length })}</p>
					{/if}
				</aside>
			{/if}
		</div>

		<details class="fold key-fold">
			<summary>{copy.keyHeading}</summary>
			<p class="hint">{copy.keyHint}</p>
			<AtlasKey words={copy} />
		</details>
	{:else}
		<section class="choose" aria-labelledby="choose-heading">
			<h2 id="choose-heading">{copy.chooseHeading}</h2>
			<p class="muted">{copy.chooseBody}</p>
		</section>
	{/if}

	</div>

	<details class="fold refine" open={Boolean(narrowing.q || narrowing.kind || narrowing.maturity || narrowing.group || narrowing.rel.length > 0)}>
	<summary>{copy.refine}</summary>
	<nav class="filters" aria-label={copy.filtersAria}>
		<div class="filter-row">
			<span class="label">{copy.filterKind}</span>
			<a href={href({ kind: null })} aria-current={view.filters.kind === '' ? 'true' : undefined} data-sveltekit-reset="false">{copy.filterAll}</a>
			{#each view.options.kinds as kind (kind)}
				<a href={href({ kind })} aria-current={view.filters.kind === kind ? 'true' : undefined} data-sveltekit-reset="false">{term(kind)}</a>
			{/each}
		</div>
		<div class="filter-row">
			<span class="label">{copy.filterMaturity}</span>
			<a href={href({ maturity: null })} aria-current={view.filters.maturity === '' ? 'true' : undefined} data-sveltekit-reset="false">{copy.filterAll}</a>
			{#each view.options.maturities as maturity (maturity)}
				<a href={href({ maturity })} aria-current={view.filters.maturity === maturity ? 'true' : undefined} data-sveltekit-reset="false"
					>{term(maturity)}</a
				>
			{/each}
		</div>
		<div class="filter-row">
			<span class="label">{copy.filterGroup}</span>
			<a href={href({ group: null })} aria-current={view.filters.group === '' ? 'true' : undefined} data-sveltekit-reset="false">{copy.filterAll}</a>
			{#each view.options.groups as group (group.id)}
				<a href={href({ group: group.id })} aria-current={view.filters.group === group.id ? 'true' : undefined} data-sveltekit-reset="false"
					>{group.title}</a
				>
			{/each}
		</div>
		{#if view.layout}
			<div class="filter-row">
				<span class="label">{copy.filterRelationships}</span>
				{#each view.options.relationshipTypes as type (type)}
					<a
						href={href({ rel: toggled(type) })}
						aria-current={view.relationshipTypes.includes(type) ? 'true' : undefined}
						title={view.relationshipTypes.includes(type) ? copy.relationshipDrawn : copy.relationshipHidden}
						data-sveltekit-reset="false">{term(type.replace('_', ' '))}</a
					>
				{/each}
			</div>
		{/if}
	</nav>
	</details>

	<section class="filed" aria-labelledby="filed-heading">
		<h2 id="filed-heading">{copy.filedHeading}</h2>
		<p class="muted">{copy.filedBody}</p>
		<details class="filed-list" bind:open={filedOpen}>
			<summary>{fill(copy.filedSummary, { records: view.counts.records })}</summary>
			<AtlasIndex
				groups={view.atlas.groups}
				records={view.atlas.records}
				matches={view.matches}
				selected={selected?.id ?? null}
				recordHref={open}
				words={copy}
				{term}
			/>
		</details>
	</section>
	<footer class="colophon">
		<span>{fill(copy.countRecords, { count: view.counts.records })}</span>
		<span>{fill(copy.countRelationships, { count: view.counts.relationships })}</span>
		<span>{fill(copy.countGroups, { groups: view.counts.groups, categories: view.counts.categories })}</span>
		<span>{fill(copy.countFree, { count: view.counts.freeStanding })}</span>
		<span title={copy.registryIdentity}>{copy.registry} <code>{view.registryDigest}</code></span>
	</footer>
	<BackLink href="/foundation" label={m.nav_foundation()} />
</PageContainer>

<style>
	.below-tabs {
		--page-header-rise: 0px;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3) var(--spacing-5);
		align-items: center;
		justify-content: space-between;
	}
	.search {
		display: flex;
		gap: var(--spacing-2);
		align-items: center;
		flex: 1 1 16rem;
		max-width: 26rem;
	}
	.label {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	/* The caption row leaves its right end to the stage's zoom controls. */
	.caption {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-5);
		align-items: baseline;
		margin: var(--spacing-3) 0 var(--spacing-2);
		padding-right: 8rem;
		min-height: 2.5rem;
	}
	.question {
		margin: 0;
		font-style: italic;
		color: var(--color-body);
		font-size: var(--text-sm);
		max-width: 78ch;
	}
	.colophon {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-5);
		padding: var(--spacing-3) 0 var(--spacing-6);
		border-top: 1px solid var(--color-border);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.04em;
		color: var(--color-muted);
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-6);
		margin: var(--spacing-4) 0;
	}
	.filter-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
		align-items: baseline;
		font-size: var(--text-sm);
	}
	.filter-row a {
		color: var(--color-muted);
		text-decoration: none;
		padding: 0 var(--spacing-1);
		border-bottom: 2px solid transparent;
	}
	.filter-row a[aria-current] {
		color: var(--color-fg);
		border-bottom-color: var(--color-primary);
	}
	.tally {
		margin: 0;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.tally a,
	.card a {
		color: var(--color-primary);
	}

	.atlas {
		position: relative;
	}
	.pace,
	.pace-choice {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-2);
		align-items: center;
	}
	.pace {
		margin: 0 0 var(--spacing-2);
	}
	.pace.touring {
		visibility: hidden;
	}
	.pace .muted {
		margin: 0 0 0 var(--spacing-3);
	}
	.tour-link {
		display: inline-flex;
		gap: var(--spacing-2);
		align-items: center;
		min-height: 2.75rem;
		margin-right: var(--spacing-4);
		color: var(--color-primary);
		font-weight: 600;
	}
	.fold {
		margin: var(--spacing-3) 0;
	}
	.fold > summary {
		cursor: pointer;
		width: fit-content;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.fold[open] > summary {
		margin-bottom: var(--spacing-2);
	}
	/* The stage is a plate in a book: a ruled frame, the drawing inside it. */
	.plate-frame {
		position: relative;
		aspect-ratio: 1600 / 1000;
		max-height: max(30rem, calc(100vh - 7rem));
		width: 100%;
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
		margin: 4px 0 var(--spacing-4);
	}
	.hint {
		margin: 0 0 var(--spacing-3);
		font-size: var(--text-xs);
		color: var(--color-muted);
	}

	.card {
		position: absolute;
		top: var(--spacing-3);
		right: var(--spacing-3);
		width: 18.5rem;
		max-height: calc(100% - var(--spacing-8));
		overflow-y: auto;
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		background: color-mix(in srgb, var(--surface-1) 94%, transparent);
		backdrop-filter: blur(3px);
		font-size: var(--text-sm);
	}
	.card header {
		position: relative;
		padding-right: var(--spacing-6);
	}
	.card h2 {
		margin: var(--spacing-1) 0 var(--spacing-2);
		font-size: var(--text-h2);
		line-height: 1.2;
	}
	.card h3 {
		margin: var(--spacing-3) 0 var(--spacing-1);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.card ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}
	.card li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--spacing-2);
		align-items: baseline;
	}
	.badges,
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		align-items: center;
		margin: 0;
	}
	.actions {
		margin-top: var(--spacing-3);
	}
	.summary {
		margin: var(--spacing-3) 0 0;
		display: -webkit-box;
		-webkit-line-clamp: 5;
		line-clamp: 5;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.close {
		position: absolute;
		top: 0;
		right: 0;
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		color: var(--color-fg);
	}
	.muted {
		color: var(--color-muted);
		font-size: var(--text-xs);
	}
	.filed,
	.choose {
		margin: var(--spacing-6) 0 var(--spacing-5);
	}
	.filed h2,
	.choose h2 {
		font-size: var(--text-h2);
		margin: 0 0 var(--spacing-1);
	}
	.filed .muted,
	.choose .muted {
		margin: 0 0 var(--spacing-4);
		max-width: 70ch;
	}
	.choose + .filed {
		margin-top: 0;
	}
	.notice {
		padding: var(--spacing-3);
		border: 1px solid var(--color-warning);
		border-radius: var(--radius-md);
	}

	@media (max-width: 1100px) {
		.card {
			position: static;
			width: auto;
			max-height: none;
			margin-bottom: var(--spacing-4);
		}
	}
	@media (max-width: 720px) {
		/* On a phone the drawing comes first; what changes it follows. The zoom controls take a row above the frame. */
		.opening {
			display: flex;
			flex-direction: column;
		}
		.pace {
			display: contents;
		}
		.tour-link,
		.atlas {
			order: -1;
		}
		.atlas:not([data-touring]) .plate-frame {
			margin-top: 2.5rem;
		}
		.pace.touring .pace-choice {
			display: none;
		}
		.controls {
			flex-wrap: wrap;
		}
		.caption {
			padding-right: 0;
		}
		.plate-frame {
			aspect-ratio: auto;
			height: 62vh;
			max-height: none;
		}
		/* On a phone the Plate is the list below: every record named, at reading size. */
		.atlas[data-perspective='plate']:not([data-touring]) .plate-frame,
		.atlas[data-perspective='plate'] ~ .key-fold {
			display: none;
		}
	}
	.filed-list > summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		cursor: pointer;
		font-weight: 600;
	}
</style>
