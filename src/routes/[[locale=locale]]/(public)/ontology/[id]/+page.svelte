<script lang="ts">
/**
 * Anatomy: one record of the ontology opened (the Atlas's fifth perspective, and where the Pattern
 * Explorer lives). The specimen shows the record as a body: what rests on it above, what it is made
 * of nested inside it, what it stands on beneath, its kin and its references beside it. Below the
 * specimen the Explorer reads the same record through its five perspectives (taxonomy, composition,
 * dependencies, evidence, adoption).
 *
 * The data is `anatomyPage`'s, and the page is a file (#lib/server/http/static-delivery.ts): it
 * holds all five readings, and the one the address asks for is opened here, in the browser. The
 * URL is the state: `from` is the stage perspective to return to, `view` and `cond` are the
 * Explorer's, and the finder's state rides along. Settled conditions change only the adoption
 * reading: on a `cond` address the file answers, and the plan for those conditions is asked of the
 * server once that reading is open. A condition's form submits `settle`, which the server renders,
 * so a reader without scripts gets the plan too.
 */
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import EnglishNote from '#lib/components/docs/EnglishNote.svelte';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import AtlasPerspectives from '#lib/components/viz/atlas/AtlasPerspectives.svelte';
import { evidenceHref } from '#lib/docs/repository-links.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyReaderState } from '#lib/ontology/anatomy-reader-state.ts';
import { type AnatomyAddress, anatomyHref, atlasHref } from '#lib/ontology/atlas-address.ts';
import { ATLAS_PERSPECTIVE_COOKIE } from '#lib/ontology/atlas-layout.ts';
import * as m from '#lib/paraglide/messages.js';
import { getCookie } from '#lib/utils/cookies.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();
const anatomy = $derived(data.anatomy);
const reading = $derived(data.reading);
const focus = $derived(reading.focus);
const known = $derived(new Map(Object.entries({ ...anatomy.known, ...reading.known })));
/**
 * How this reader looks at the record. A file was written before any address was asked, so what
 * the data says is the bare address; once the page runs, the address itself is read, the same way
 * the server reads it for a rendered page.
 */
let inBrowser = $state(false);
$effect(() => {
	inBrowser = true;
});
const reader = $derived(
	inBrowser
		? anatomyReaderState(page.url.searchParams, { remembered: getCookie(ATLAS_PERSPECTIVE_COOKIE) }, data.narrowable)
		: { view: reading.perspective, stage: data.stage, narrowing: data.narrowing },
);
/** The conditions the address settles: asked of the server (`settle`), or carried by a link (`cond`). */
const settled = $derived(
	inBrowser ? [...page.url.searchParams.getAll('settle'), ...page.url.searchParams.getAll('cond')] : [],
);
/** The file cannot hold the plan for a `cond` address: once the adoption reading is open, the server is asked for it. */
$effect(() => {
	if (reader.view === 'adoption' && settled.length > 0 && !page.url.searchParams.has('settle'))
		goto(read({ cond: [], settle: settled }), { replace: true, reset: false });
});
const narrowing = $derived({
	q: reader.narrowing.q || null,
	kind: reader.narrowing.kind || null,
	maturity: reader.narrowing.maturity || null,
	group: reader.narrowing.group || null,
	rel: reader.narrowing.rel,
});
const hasKin = $derived(anatomy.generalizations.length + anatomy.specializations.length + anatomy.wholes.length > 0);
/** What the record does not have, said once under the specimen instead of as empty regions inside it. */
const absent = $derived(
	[
		anatomy.restingOnIt.length === 0 && 'Nothing builds on it or contains it yet',
		anatomy.generalizations.length === 0 && 'it specializes nothing',
		anatomy.specializations.length === 0 && 'nothing specializes it',
		anatomy.wholes.length === 0 && 'no whole contains it',
		anatomy.references.length === 0 && 'it references nothing',
		anatomy.referencedBy.length === 0 && 'nothing references it',
	].filter((line): line is string => typeof line === 'string'),
);
const stageLabel = $derived(data.perspectives.find((perspective) => perspective.id === reader.stage)?.label ?? 'Atlas');

/** This record's address with one thing changed (the Explorer perspective, a settled condition). */
function read(change: AnatomyAddress): string {
	return localizeHref(
		anatomyHref(anatomy.id, {
			from: reader.stage,
			view: reader.view,
			cond: settled,
			...narrowing,
			...change,
		}),
	);
}
/**
 * What a condition's form carries: this record's address with that condition left out. The form,
 * not a link, settles a condition, so no file publishes an address into the condition space.
 */
const carried = (others: string[]) => [...new URL(read({ cond: [], settle: others }), 'http://record').searchParams];
/** Another record's anatomy, read the same way; its conditions are its own. */
const select = (id: string) => localizeHref(anatomyHref(id, { from: reader.stage, view: reader.view, ...narrowing }));
/** The stage, in the given perspective, with this record still selected. */
const stage = (perspective: string) => localizeHref(atlasHref({ perspective, id: anatomy.id, ...narrowing }));

/** How a relationship reaches the record: authored on it, or inherited from a generalization. */
const origin = (entry: { inheritedFrom?: string }) =>
	entry.inheritedFrom ? ` · inherited from ${entry.inheritedFrom}` : '';
const titleOf = (id: string) => known.get(id)?.title ?? id;
const standing = (invariant: { inherited: boolean; by: string[]; gap?: string | null }) =>
	[
		invariant.inherited && 'inherited',
		invariant.by.length > 0 && `by ${invariant.by.join(', ')}`,
		invariant.gap && `gap: ${invariant.gap}`,
	]
		.filter(Boolean)
		.map((part) => ` · ${part}`)
		.join('');

const STATE_VARIANT: Record<string, 'success' | 'default' | 'muted' | 'error' | 'warning' | 'secondary'> = {
	verified: 'success',
	partial: 'default',
	unverified: 'muted',
	unassessed: 'muted',
	failing: 'error',
	stale: 'warning',
	unavailable: 'muted',
	verifies: 'success',
	'partially-verifies': 'default',
	'supports-claims': 'secondary',
	demonstrates: 'secondary',
	unscoped: 'muted',
	failed: 'error',
	incomplete: 'error',
	'expected-failure': 'error',
	skipped: 'warning',
	'not-run': 'muted',
	'missing-file': 'warning',
	'invalid-observation': 'warning',
	'unverified-showcase': 'muted',
};
</script>

{#snippet readingHead(id: string)}
	{@const text = reading.perspectives.find((perspective) => perspective.id === id)}
	<h3 class="reading-name">{text?.label}</h3>
	<p class="muted question">{text?.question}</p>
{/snippet}

{#snippet record(id: string, note?: string)}
	<a class="record" href={select(id)} aria-current={anatomy.id === id ? 'true' : undefined}>
		<span class="record-title">{titleOf(id)}</span>
		<span class="record-meta">
			<code>{id}</code>
			{#if known.get(id)}· {known.get(id)?.kind} · {known.get(id)?.maturity}{/if}
			{#if note}· {note}{/if}
		</span>
	</a>
{/snippet}

{#snippet list(ids: string[], empty: string)}
	{#if ids.length === 0}
		<p class="muted">{empty}</p>
	{:else}
		<ul class="records">
			{#each ids as id (id)}<li>{@render record(id)}</li>{/each}
		</ul>
	{/if}
{/snippet}

{#snippet chip(id: string, note?: string)}
	<a class="chip {known.get(id)?.kind ?? ''} {known.get(id)?.tier ?? ''}" href={select(id)}>
		<span class="mark" aria-hidden="true"></span>
		<span>{titleOf(id)}</span>
		{#if note}<span class="note">{note}</span>{/if}
	</a>
{/snippet}

{#snippet chips(ids: string[], empty: string)}
	{#if ids.length === 0}
		<p class="muted">{empty}</p>
	{:else}
		<ul class="chips">
			{#each ids as id (id)}<li>{@render chip(id)}</li>{/each}
		</ul>
	{/if}
{/snippet}

{#snippet part(node: (typeof anatomy.parts)[number])}
	<li class="part {node.level}" class:pointer={node.pointer} data-part={node.id}>
		<div class="part-head">
			<span class="diamond" aria-hidden="true"></span>
			<a href={select(node.id)}>{titleOf(node.id)}</a>
			<span class="level">{node.level}{node.when ? `, when ${node.when}` : ''}</span>
			{#if node.inheritedFrom}<span class="level">inherited from {titleOf(node.inheritedFrom)}</span>{/if}
			{#if node.pointer}
				<span class="level">the same record as above: one identity, reached by another path</span>
			{:else if node.sharedWith.length > 0}
				<span class="shared" title={node.sharedWith.map(titleOf).join(', ')}
					>shared with {node.sharedWith.length} other whole{node.sharedWith.length === 1 ? '' : 's'}</span
				>
			{/if}
		</div>
		{#if node.why && !node.pointer}<p class="why">{node.why}</p>{/if}
		{#if node.parts.length > 0}
			<ul class="parts">
				{#each node.parts as inner (inner.id)}{@render part(inner)}{/each}
			</ul>
		{/if}
	</li>
{/snippet}

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={anatomy.title}
		description={anatomy.summary}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: m.nav_foundation(), href: '/foundation' }, { label: m.nav_ontology(), href: stage(reader.stage) }, { label: anatomy.title }]}
		compact
	/>
	<EnglishNote />
	<div class="record-page" lang="en">

	<div class="controls">
		<Button href={stage(reader.stage)} variant="outline" size="sm">
			<span class="i-lucide-arrow-left mr-2" aria-hidden="true"></span>
			Back to {stageLabel}
		</Button>
		<AtlasPerspectives
			label="Atlas perspectives"
			perspectives={data.perspectives}
			current="anatomy"
			hrefOf={(perspective) => (perspective === 'anatomy' ? read({}) : stage(perspective))}
		/>
	</div>

	<div class="specimen" aria-label="Anatomy of {anatomy.title}">
		{#if anatomy.restingOnIt.length > 0}
			<section class="above" aria-labelledby="above-heading">
				<h2 id="above-heading">Rests on it <span class="count">{anatomy.restingOnIt.length}</span></h2>
				{@render chips(anatomy.restingOnIt, '')}
			</section>
		{/if}

		<div class="body">
			{#if hasKin}
				<aside class="beside left" aria-label="Kin and wholes">
					{#if anatomy.generalizations.length > 0}
						<h2>A kind of</h2>
						{@render chips(anatomy.generalizations, '')}
					{/if}
					{#if anatomy.specializations.length > 0}
						<h2>Specialized by <span class="count">{anatomy.specializations.length}</span></h2>
						{@render chips(anatomy.specializations, '')}
					{/if}
					{#if anatomy.wholes.length > 0}
						<h2>Part of <span class="count">{anatomy.wholes.length}</span></h2>
						<ul class="chips">
							{#each anatomy.wholes as whole (whole.id)}
								<li>{@render chip(whole.id, `${whole.level ?? ''}${origin(whole)}`)}</li>
							{/each}
						</ul>
					{/if}
				</aside>
			{/if}

			<section class="core" aria-labelledby="core-heading">
				<header class="plate-label">
					<p class="eyebrow">{anatomy.filed}</p>
					<p class="badges">
						<code>{anatomy.id}</code>
						<Badge variant="outline">{anatomy.kind}</Badge>
						<Badge variant="secondary">{anatomy.tier}</Badge>
						<span>health: {anatomy.health}</span>
						<a href={localizeHref(anatomy.docsUrl)}>Pattern page</a>
					</p>
					<ol class="ladder" aria-label="Maturity, derived from evidence">
						{#each anatomy.ladder as step (step.rung)}
							<li class:reached={step.reached} aria-current={step.current ? 'step' : undefined}>{step.rung}</li>
						{/each}
					</ol>
					{#if anatomy.ladderReason}<p class="muted">{anatomy.ladderReason}</p>{/if}
				</header>
				<h2 id="core-heading">Made of <span class="count">{anatomy.partCount}</span></h2>
				{#if anatomy.parts.length === 0}
					<p class="muted">A single piece: it composes no other record.</p>
				{:else}
					<ul class="parts">
						{#each anatomy.parts as node (node.id)}{@render part(node)}{/each}
					</ul>
					<p class="muted">
						Filled diamond: always part of it. Hollow, dashed: when its condition holds. Hollow, dotted: may be left out.
					</p>
				{/if}
			</section>

			{#if anatomy.references.length + anatomy.referencedBy.length > 0}
				<aside class="beside right" aria-label="References">
					{#if anatomy.references.length > 0}
						<h2>References <span class="count">{anatomy.references.length}</span></h2>
						{@render chips(anatomy.references, '')}
					{/if}
					{#if anatomy.referencedBy.length > 0}
						<h2>Referenced by <span class="count">{anatomy.referencedBy.length}</span></h2>
						{@render chips(anatomy.referencedBy, '')}
					{/if}
					<p class="muted">Context only: a reference is never a step.</p>
				</aside>
			{/if}
		</div>

		<section class="ground" aria-labelledby="ground-heading">
			<h2 id="ground-heading">Stands on <span class="count">{anatomy.ground.reduce((sum, layer) => sum + layer.records.length, 0)}</span></h2>
			{#if anatomy.ground.length === 0}<p class="muted">Nothing beneath it: adopting it builds only itself.</p>{/if}
			{#each anatomy.ground as layer (layer.hops)}
				<div class="layer">
					<span class="depth">{layer.hops} hop{layer.hops === 1 ? '' : 's'}</span>
					<ul class="chips">
						{#each layer.records as step (step.id)}
							<li>{@render chip(step.id, step.relation === 'builds_on' ? 'foundation' : 'required part')}</li>
						{/each}
					</ul>
				</div>
			{/each}
			<div class="bedrock">
				<span class="depth">bedrock</span>
				{#if anatomy.needs.length === 0}
					<p class="muted">No infrastructure beyond the app runtime.</p>
				{:else}
					<ul class="needs">
						{#each anatomy.needs as need (need.label)}<li><strong>{need.level}</strong> {need.label}</li>{/each}
					</ul>
				{/if}
			</div>
		</section>
	</div>

	{#if absent.length > 0}
		<p class="absent">{absent.join(' · ')}</p>
	{/if}

	<div class="findings">
		<section aria-labelledby="invariants-heading">
			<h2 id="invariants-heading">Holds <span class="count">{anatomy.invariants.length}</span></h2>
			{#if anatomy.invariants.length === 0}<p class="muted">It states no invariant.</p>{/if}
			<ul class="plain invariants">
				{#each anatomy.invariants as invariant (invariant.id)}
					<li>
						<Badge variant={STATE_VARIANT[invariant.status]}>{invariant.label}</Badge>
						{invariant.text}{invariant.inherited ? ' (inherited)' : ''}
					</li>
				{/each}
			</ul>
			<p class="muted">
				{anatomy.checks.executed} of {anatomy.checks.total} checks executed, {anatomy.checks.verifying} verifying,
				{anatomy.checks.demonstrating} demonstrating. <a href={read({ view: 'evidence' })} data-sveltekit-reset="false">Read the evidence</a>
			</p>
		</section>
		<section aria-labelledby="implementation-heading">
			<h2 id="implementation-heading">Implemented in <span class="count">{anatomy.code.length}</span></h2>
			{#if anatomy.code.length === 0}<p class="muted">It names no code.</p>{/if}
			<ul class="plain refs">
				{#each anatomy.code as ref (ref.path)}
					{@const link = evidenceHref(ref.path)}
					<li><a href={link.href} rel={link.external ? 'noopener' : undefined}><code>{ref.path}</code></a>{ref.note ? ` ${ref.note}` : ''}</li>
				{/each}
			</ul>
			<h2>Explained in <span class="count">{anatomy.docs.length}</span></h2>
			<ul class="plain refs">
				{#each anatomy.docs as ref (ref.path)}
					{@const link = evidenceHref(ref.path)}
					<li><a href={link.href} rel={link.external ? 'noopener' : undefined}><code>{ref.path}</code></a>{ref.note ? ` ${ref.note}` : ''}</li>
				{/each}
			</ul>
		</section>
		<section class="lexicon" aria-labelledby="lexicon-heading">
			<h2 id="lexicon-heading">Lexicon <span class="count">{anatomy.lexicon.words}</span></h2>
			<p class="muted">
				The words that point at it. Lexical evidence only: never a relationship, an ownership or a permission.
			</p>
			<dl>
				{#each anatomy.lexicon.shelves as shelf (shelf.heading)}
					<dt>{shelf.heading}</dt>
					<dd>
						<ul class="terms">
							{#each shelf.terms as term, index (index)}
								<li><span lang={term.lang}>{term.text}</span>{#if term.aside}<small>{term.aside}</small>{/if}</li>
							{/each}
						</ul>
					</dd>
				{/each}
			</dl>
			{#each anatomy.lexicon.remarks as remark (remark)}<p class="muted">{remark}</p>{/each}
		</section>
	</div>

	<section class="reading" aria-labelledby="reading-heading">
		<h2 id="reading-heading">Read it as</h2>
		{#if reader.view === null}
			<p class="muted">The Pattern Explorer's five readings of this record, each in full. Choose one.</p>
		{/if}
		<nav class="readings" aria-label="Explorer perspectives">
			{#each reading.perspectives as perspective (perspective.id)}
				<a href={read({ view: perspective.id })} data-sveltekit-reset="false" aria-current={reader.view === perspective.id ? 'page' : undefined}
					>{perspective.label}</a
				>
			{/each}
		</nav>

		{#if focus.perspectives.taxonomy}
			{@const t = focus.perspectives.taxonomy}
		<div class="reading-body" data-reading="taxonomy" hidden={reader.view !== 'taxonomy'}>
			{@render readingHead('taxonomy')}
			<dl class="facts">
				<dt>Kind</dt>
				<dd>{t.kind}</dd>
				<dt>Filed under</dt>
				<dd>{t.group.title} › {t.category.title}</dd>
				<dt>Capabilities</dt>
				<dd>{t.capabilities.join(', ') || '—'}</dd>
			</dl>
			<h3>Also in {t.category.title} ({t.siblings.length})</h3>
			<p class="muted">Filing is navigation: a sibling is not a dependency.</p>
			{@render list(t.siblings, 'Nothing else is filed here.')}
		</div>
		{/if}
		{#if focus.perspectives.composition}
			{@const c = focus.perspectives.composition}
		<div class="reading-body" data-reading="composition" hidden={reader.view !== 'composition'}>
			{@render readingHead('composition')}
			<div class="columns">
				<section>
					<h3>Part of ({c.partOf.length})</h3>
					{#if c.partOf.length === 0}<p class="muted">No whole composes it.</p>{/if}
					<ul class="records">
						{#each c.partOf as whole (whole.id)}<li>{@render record(whole.id, `${whole.level}${whole.when ? ` when ${whole.when}` : ''}${origin(whole)}`)}</li>{/each}
					</ul>
					<h3>Kind of</h3>
					{@render list(c.generalizations, 'It specializes nothing.')}
					<h3>Specialized by ({c.specializations.length})</h3>
					{@render list(c.specializations, 'Nothing specializes it.')}
				</section>
				<section>
					<h3>Made of ({c.constituents.length})</h3>
					{#if c.constituents.length === 0}<p class="muted">It composes no other record.</p>{/if}
					<ul class="records tree">
						{#each c.constituents as node (node.id)}
							<li style:--depth={node.depth - 1}>
								{@render record(
									node.id,
									`${node.partOf.map((p) => `${p.level} in ${p.id}${origin(p)}`).join('; ')}${node.sharedWith.length ? ` · also in ${node.sharedWith.length} other` : ''}`,
								)}
							</li>
						{/each}
					</ul>
					<p class="muted">
						Effective composition: what adopting it obliges, authored on a record or inherited from its
						generalization (named). Each record appears once, at its nearest depth; every whole it is part of is named.
					</p>
				</section>
			</div>
		</div>
		{/if}
		{#if focus.perspectives.dependencies}
			{@const d = focus.perspectives.dependencies}
		<div class="reading-body" data-reading="dependencies" hidden={reader.view !== 'dependencies'}>
			{@render readingHead('dependencies')}
			<div class="columns">
				<section>
					<h3>Built on, directly ({d.foundations.length})</h3>
					{#if d.foundations.length === 0}<p class="muted">No foundation.</p>{/if}
					<ul class="records">
						{#each d.foundations as foundation (foundation.id)}<li>{@render record(foundation.id, `foundation${origin(foundation)}`)}</li>{/each}
					</ul>
					<h3>Prerequisites: adopting it builds ({focus.prerequisites.length}, in order)</h3>
					<ol class="records">
						{#each focus.prerequisites as step (step.id)}<li>{@render record(step.id, `${step.relation === 'builds_on' ? 'foundation' : 'required part'}, ${step.depth} hop${step.depth === 1 ? '' : 's'}`)}</li>{/each}
					</ol>
					{#if focus.prerequisites.length === 0}<p class="muted">Nothing beyond itself.</p>{/if}
					<h3>Infrastructure</h3>
					{#if d.needs.length === 0}<p class="muted">Nothing beyond the app runtime.</p>{/if}
					<ul class="plain">
						{#each d.needs as need (need.need)}<li><strong>{need.level}</strong> {need.label}</li>{/each}
					</ul>
					<h3>Assumes</h3>
					{#if d.assumptions.length === 0}<p class="muted">No scoped platform assumption.</p>{/if}
					<ul class="plain">
						{#each d.assumptions as assumption (assumption.id)}<li><a href={select(assumption.id)}>{titleOf(assumption.id)}</a> — {assumption.why}</li>{/each}
					</ul>
				</section>
				<section>
					<h3>Built on or contained by ({focus.allDependents.length})</h3>
					{@render list(focus.allDependents, 'Nothing builds on it yet.')}
					<h3>References (context, never a prerequisite)</h3>
					{@render list(d.references, 'It references nothing.')}
					<h3>Referenced by</h3>
					{@render list(d.referencedBy, 'Nothing references it.')}
					{#if d.equivalents.length > 0}
						<h3>Existing equivalents a target may already have</h3>
						<ul class="plain">
							{#each d.equivalents as eq (eq.approach)}<li>{eq.approach} — prefer when {eq.preferWhen}</li>{/each}
						</ul>
					{/if}
				</section>
			</div>
		</div>
		{/if}
		{#if focus.perspectives.evidence}
			{@const e = focus.perspectives.evidence}
		<div class="reading-body" data-reading="evidence" hidden={reader.view !== 'evidence'}>
			{@render readingHead('evidence')}
			<section class="maturity">
				<p><strong>Maturity: {e.maturity}</strong> — {e.reason}</p>
				<p><strong>Health:</strong> {e.health}. Health is reported beside maturity and never folded into it.</p>
				<p class="muted">{e.provenMeaning}. Maturity is not a quality score, and a demonstration never verifies every contract.</p>
				<p class="muted">
					{e.counts.failing} failing invariant(s) · {e.counts.gaps} evidence gap(s) (unverified or partial — a gap is not a failure) ·
					{e.counts.executed} of {e.checks.length} checks executed · {e.counts.verifying} verifying · {e.counts.demonstrating} demonstrating (a demonstration never verifies an invariant) ·
					{e.counts.showcasesUnverified} showcase(s) without a passing check
				</p>
			</section>
			<h3>Invariants ({e.invariants.length})</h3>
			<ul class="plain invariants">
				{#each e.invariants as inv (inv.id)}
					<li>
						<Badge variant={STATE_VARIANT[inv.status]}>{inv.label}</Badge>
						{inv.text}
						<span class="muted"><code>{inv.id}</code>{standing(inv)}</span>
					</li>
				{/each}
			</ul>
			<h3>Checks ({e.checks.length})</h3>
			{#each e.checks as check (check.ref)}
				{@const link = evidenceHref(check.path)}
				<details class="check">
					<summary>
						<Badge variant={STATE_VARIANT[check.decision]}>{check.label}</Badge>
						<span>{check.kind}</span>
						<code>{check.ref}</code>
					</summary>
					<dl class="facts">
						<dt>Reference</dt>
						<dd>{#if check.appRoute}{check.path}{:else}<a href={link.href} rel={link.external ? 'noopener' : undefined}>{check.path}</a>{/if}</dd>
						{#if check.tests.length}<dt>Tests</dt><dd>{check.tests.join(' · ')}</dd>{/if}
						<dt>Environments</dt>
						<dd>{check.environments.join(', ')}</dd>
						<dt>Result</dt>
						<dd>{check.result === 'none' ? (check.via ? `no observation of its own; judged through ${check.via.evidence} (${check.via.decision})` : 'no recorded execution') : check.result}{check.counts ? ', counts now' : ''}{check.observed.length ? ` · observed in ${check.observed.join(', ')}` : ''}{check.unobserved.length ? ` · declared but not observed: ${check.unobserved.join(', ')}` : ''}</dd>
						{#if check.verifies.length}<dt>Verifies</dt><dd>{check.verifies.join(', ')}</dd>{/if}
						{#if check.partial.length}<dt>Partly verifies</dt><dd>{check.partial.join(', ')}</dd>{/if}
						{#if check.health}<dt>Attention</dt><dd>{check.health.state}: {check.health.detail}</dd>{/if}
						<dt>Covers</dt>
						<dd>
							{#if check.covers.length === 0}nothing{/if}
							{#each check.covers as cover (cover.invariant)}<div><code>{cover.invariant}</code>{cover.partial ? ` — partly: ${cover.partial}` : ''}</div>{/each}
						</dd>
						{#if check.claims.length}<dt>Claims</dt><dd>{#each check.claims as claim (claim)}<div>{claim}</div>{/each}</dd>{/if}
					</dl>
				</details>
			{/each}
		</div>
		{/if}
		{#if focus.perspectives.adoption}
			{@const a = focus.perspectives.adoption}
		<div class="reading-body" data-reading="adoption" hidden={reader.view !== 'adoption'}>
			{@render readingHead('adoption')}
			<p class="muted">The planner's plan, as <code>recommend_emulation_plan</code> assembles it for this id. Settle a condition to see it change.</p>
			{#if a.conditions.length > 0}
				<h3>Conditions</h3>
				<ul class="plain">
					{#each a.conditions as condition (condition.id)}
						{@const others = reading.conditions.filter((c) => c.id !== condition.id).map((c) => `${c.id}:${c.state}`)}
						{@const fields = carried(others)}
						<li>
							<code>{condition.id}</code> — {condition.when} · <strong>{condition.state}</strong>
							<form class="settle" method="get" action={localizeHref(anatomyHref(anatomy.id))} data-sveltekit-reset="false">
								{#each fields as [name, value], index (index)}<input type="hidden" {name} {value} />{/each}
								<Button type="submit" variant="link" size="inline" name="settle" value={`${condition.id}:satisfied`}>satisfied</Button>
								<Button type="submit" variant="link" size="inline" name="settle" value={`${condition.id}:unsatisfied`}>unsatisfied</Button>
								{#if condition.state !== 'unknown'}<Button type="submit" variant="link" size="inline">unknown</Button>{/if}
							</form>
						</li>
					{/each}
				</ul>
			{/if}
			<h3>Steps ({a.steps.length})</h3>
			<ol class="records">
				{#each a.steps as step (step.id)}<li>{@render record(step.id, `${step.action}${step.blocked ? ' · blocked' : ''} — ${step.why}`)}</li>{/each}
			</ol>
			<h3>Needs</h3>
			<ul class="plain">
				{#each a.needs as need (need.label)}<li>{need.label}{need.status ? ` · ${need.status}` : ''}</li>{/each}
			</ul>
			{#if a.open.length > 0}
				<h3>Left open (never adopted silently)</h3>
				{@render list(a.open, '')}
			{/if}
			{#if a.principles.length + a.conventions.length > 0}
				<h3>Applied, not built</h3>
				{@render list([...a.principles, ...a.conventions], '')}
			{/if}
		</div>
		{/if}
	</section>
	</div>
	<BackLink href="/ontology" label={m.nav_ontology()} />
</PageContainer>

<style>
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3) var(--spacing-5);
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--spacing-4);
	}
	/* The record's own plate, at the head of its frame. */
	.plate-label {
		padding-bottom: var(--spacing-4);
		margin-bottom: var(--spacing-4);
		border-bottom: 1px solid var(--color-fg);
	}
	.absent {
		margin: calc(-1 * var(--spacing-3)) 0 var(--spacing-6);
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.eyebrow,
	.specimen h2,
	.findings h2,
	.depth {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.eyebrow {
		margin: 0 0 var(--spacing-2);
	}
	.count {
		color: var(--color-muted);
		letter-spacing: 0;
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
		align-items: center;
		font-size: var(--text-sm);
		margin: 0;
	}
	.badges a,
	.findings a,
	.facts a {
		color: var(--color-primary);
	}

	/* The maturity ladder: four rungs, the reached ones inked. */
	.ladder {
		display: flex;
		flex-wrap: wrap;
		list-style: none;
		margin: var(--spacing-3) 0 var(--spacing-1);
		padding: 0;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
	}
	.ladder li {
		padding: var(--spacing-1) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-left-width: 0;
		color: var(--color-muted);
	}
	.ladder li:first-child {
		border-left-width: 1px;
	}
	.ladder li.reached {
		border-color: var(--color-fg);
		color: var(--color-fg);
	}
	.ladder li.reached + li:not(.reached) {
		border-left: 1px solid var(--color-fg);
	}
	.ladder li[aria-current] {
		background: var(--color-fg);
		color: var(--color-bg);
	}

	/* The specimen: a ruled plate, three bands. */
	.specimen {
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
		margin: 4px 0 var(--spacing-6);
	}
	.specimen h2,
	.findings h2 {
		margin: 0 0 var(--spacing-2);
	}
	.specimen h2:not(:first-child),
	.findings h2:not(:first-child) {
		margin-top: var(--spacing-4);
	}
	.above {
		padding: var(--spacing-4);
		border-bottom: 1px dashed var(--color-fg);
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 7px,
			color-mix(in srgb, var(--color-muted) 16%, transparent) 7px 8px
		);
	}
	.body {
		display: flex;
		align-items: stretch;
	}
	.beside {
		flex: 0 0 15rem;
		min-width: 0;
		padding: var(--spacing-4);
	}
	.beside.left {
		border-right: 1px dashed var(--color-fg);
	}
	.beside.right {
		border-left: 1px dashed var(--color-fg);
	}
	/* The record itself: the heaviest frame on the plate, its constituents nested inside it. */
	.core {
		flex: 1 1 0;
		min-width: 0;
		margin: var(--spacing-4);
		padding: var(--spacing-4) var(--spacing-5);
		border: 2px solid var(--color-fg);
		box-shadow: 4px 4px 0 color-mix(in srgb, var(--color-fg) 14%, transparent);
		background: var(--color-bg);
	}

	/* Nested parts: each constituent a frame inside its whole. */
	.parts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}
	.part {
		border: 1.5px solid var(--color-accent);
		padding: var(--spacing-2) var(--spacing-3);
		background: color-mix(in srgb, var(--color-accent) 4%, transparent);
	}
	.part.conditional {
		border-style: dashed;
	}
	.part.optional {
		border-style: dotted;
	}
	.part.pointer {
		border-color: var(--color-muted);
		background: none;
	}
	.part .parts {
		margin-top: var(--spacing-2);
	}
	.part-head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		align-items: baseline;
	}
	.part-head a {
		font-weight: 600;
		font-size: var(--text-sm);
		color: var(--color-fg);
		text-decoration: none;
	}
	.part-head a:hover {
		text-decoration: underline;
	}
	.diamond {
		width: 0.55rem;
		height: 0.55rem;
		transform: rotate(45deg);
		border: 1.5px solid var(--color-accent);
		background: var(--color-accent);
		align-self: center;
		flex: none;
	}
	.conditional > .part-head .diamond,
	.optional > .part-head .diamond {
		background: var(--surface-1);
	}
	.level,
	.shared,
	.why,
	.note {
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.shared {
		border-bottom: 1px dotted var(--color-muted);
	}
	.why {
		margin: var(--spacing-1) 0 0;
		max-width: 75ch;
	}

	/* The ground: one layer per hop, then bedrock. */
	.ground {
		border-top: 1px solid var(--color-fg);
		padding: var(--spacing-4) var(--spacing-4) 0;
	}
	.layer,
	.bedrock {
		display: grid;
		grid-template-columns: 5rem minmax(0, 1fr);
		gap: var(--spacing-3);
		align-items: baseline;
		padding: var(--spacing-2) 0;
		border-top: 1px solid var(--color-border);
	}
	.bedrock {
		margin: 0 calc(-1 * var(--spacing-4));
		padding: var(--spacing-3) var(--spacing-4);
		border-top: 1px solid var(--color-fg);
		background-image: radial-gradient(color-mix(in srgb, var(--color-muted) 45%, transparent) 0.6px, transparent 0.8px);
		background-size: 7px 7px;
	}
	.needs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-5);
		font-size: var(--text-sm);
	}

	.chips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
	}
	.chip {
		display: inline-flex;
		align-items: baseline;
		gap: var(--spacing-2);
		padding: 0.15rem var(--spacing-2);
		border: 1px solid var(--color-border);
		background: var(--surface-1);
		color: var(--color-fg);
		text-decoration: none;
		font-size: var(--text-sm);
	}
	.chip:hover,
	.chip:focus-visible {
		border-color: var(--color-primary);
	}
	.mark {
		width: 0.55rem;
		height: 0.55rem;
		border: 1.5px solid var(--color-fg);
		border-radius: 50%;
		flex: none;
		align-self: center;
	}
	.deep .mark {
		background: var(--color-fg);
	}
	.workflow .mark {
		border-radius: 1px;
	}
	.principle .mark {
		border-radius: 0;
		clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
		background: var(--color-fg);
	}

	.findings {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-6);
		margin-bottom: var(--spacing-6);
	}
	.refs {
		list-style: none;
		padding: 0;
	}
	.invariants {
		list-style: none;
		padding: 0;
	}
	.lexicon {
		grid-column: 1 / -1;
	}
	.lexicon dl {
		display: grid;
		grid-template-columns: minmax(8rem, max-content) minmax(0, 1fr);
		gap: var(--spacing-2) var(--spacing-4);
		margin: var(--spacing-3) 0 0;
		font-size: var(--text-sm);
	}
	.lexicon dt {
		color: var(--color-muted);
	}
	.lexicon dd {
		margin: 0;
	}
	.terms {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-4);
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.terms small {
		margin-left: var(--spacing-2);
		color: var(--color-muted);
		font-size: var(--text-xs);
	}

	.reading {
		border-top: 1px solid var(--color-fg);
		padding-top: var(--spacing-4);
		margin-bottom: var(--spacing-7);
	}
	.reading > h2 {
		font-size: var(--text-h2);
		margin: 0;
	}
	.readings {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
		padding-bottom: var(--spacing-2);
		margin-top: var(--spacing-3);
	}
	.readings a {
		color: var(--color-muted);
		text-decoration: none;
		padding: 0 var(--spacing-1);
		border-bottom: 2px solid transparent;
	}
	.readings a[aria-current] {
		color: var(--color-fg);
		border-bottom-color: var(--color-primary);
	}
	.question {
		margin-top: var(--spacing-2);
	}
	/* The open reading is named by the navigation above it. */
	.reading-name {
		display: none;
	}
	/* Without scripting nothing can open a reading, so all five are shown, each under its name. */
	@media (scripting: none) {
		.reading-body[hidden] {
			display: block;
		}
		.reading-name {
			display: block;
		}
	}
	.records {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}
	ol.records {
		list-style: decimal;
		padding-left: var(--spacing-5);
	}
	.results {
		max-height: 60vh;
		overflow-y: auto;
	}
	.tree li {
		padding-left: calc(var(--depth, 0) * var(--spacing-4));
	}
	.record {
		display: flex;
		flex-direction: column;
		padding: var(--spacing-1) var(--spacing-2);
		border-left: 2px solid transparent;
		text-decoration: none;
		color: inherit;
	}
	.record:hover,
	.record[aria-current] {
		border-left-color: var(--color-primary);
		background-color: color-mix(in srgb, var(--color-muted) 8%, transparent);
	}
	.record-title {
		font-weight: 600;
		font-size: var(--text-sm);
	}
	.record-meta,
	.muted {
		color: var(--color-muted);
		font-size: var(--text-xs);
	}
	.muted {
		margin: var(--spacing-2) 0 0;
	}
	.columns {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-6);
	}
	h3 {
		font-size: var(--text-sm);
		font-weight: 600;
		margin: var(--spacing-4) 0 var(--spacing-2);
	}
	.plain {
		margin: 0;
		padding-left: var(--spacing-4);
		font-size: var(--text-sm);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}
	.settle {
		display: inline-flex;
		gap: var(--spacing-2);
		margin-left: var(--spacing-2);
	}
	.facts {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--spacing-1) var(--spacing-4);
		font-size: var(--text-sm);
		margin: var(--spacing-2) 0;
	}
	.facts dt {
		color: var(--color-muted);
	}
	.facts dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.check {
		border-top: 1px solid var(--color-border);
		padding: var(--spacing-2) 0;
	}
	.check summary {
		display: flex;
		gap: var(--spacing-3);
		align-items: center;
		cursor: pointer;
		font-size: var(--text-sm);
	}
	.notice {
		padding: var(--spacing-3);
		border: 1px solid var(--color-warning);
		border-radius: var(--radius-md);
	}
	code {
		font-size: var(--text-xs);
		overflow-wrap: anywhere;
	}
	@media (max-width: 980px) {
		.findings,
		.columns,
		.lexicon dl {
			grid-template-columns: minmax(0, 1fr);
		}
		.body {
			flex-direction: column;
		}
		.beside {
			flex-basis: auto;
		}
		.beside.left,
		.beside.right {
			border: 0;
			border-block: 1px dashed var(--color-fg);
		}
		.core {
			margin: var(--spacing-3);
			padding: var(--spacing-3);
		}
		.layer,
		.bedrock {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--spacing-1);
		}
	}
</style>
