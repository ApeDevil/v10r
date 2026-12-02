<script lang="ts">
/**
 * The Pattern Explorer: five perspectives (taxonomy, composition, dependencies, evidence, adoption)
 * over the one registry, graph and verification projection the MCP tools use. Server-rendered from
 * `explorerView` (the `explore_patterns` projection); the URL is the state, so a perspective change
 * keeps the selection, the search and the filters, and every view is a shareable link.
 */
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge, Button, Input } from '#lib/components/primitives/index.ts';
import { evidenceHref } from '#lib/docs/repository-links.ts';

let { data } = $props();
const view = $derived(data.view);
const focus = $derived(view.focus?.focus ?? null);
const known = $derived(
	new Map([...view.overview.patterns, ...view.results, ...(view.focus?.patterns ?? [])].map((p) => [p.id, p])),
);

/** A link that changes only what it names and keeps the rest of the state. */
function href(change: Record<string, string | null | string[]>): string {
	const params = new URLSearchParams();
	const current: Record<string, string | string[] | null> = {
		id: focus?.id ?? null,
		view: view.perspective,
		q: view.filters.q || null,
		kind: view.filters.kind || null,
		maturity: view.filters.maturity || null,
		group: view.filters.group || null,
		all: view.filters.all ? '1' : null,
		cond: view.conditions.map((c) => `${c.id}:${c.state}`),
		...change,
	};
	for (const [key, value] of Object.entries(current)) {
		if (Array.isArray(value)) for (const item of value) params.append(key, item);
		else if (value) params.set(key, value);
	}
	const query = params.toString();
	return `/docs/pattern-library/explorer${query ? `?${query}` : ''}`;
}
const select = (id: string) => href({ id, cond: [] });
/** How a relationship reaches the record: authored on it, or inherited from a generalization. */
const origin = (entry: { inheritedFrom?: string }) =>
	entry.inheritedFrom ? ` · inherited from ${entry.inheritedFrom}` : '';
const titleOf = (id: string) => known.get(id)?.title ?? id;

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

{#snippet record(id: string, note?: string)}
	<a class="record" href={select(id)} aria-current={focus?.id === id ? 'true' : undefined}>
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

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title="Pattern Explorer"
		description={`${view.total} records, five perspectives, one source: the registry, relationship graph and evidence projection the MCP tools and Vely read (registry ${view.registryDigest}).`}
		breadcrumbs={[
			{ label: 'Home', href: '/' },
			{ label: 'Docs', href: '/docs' },
			{ label: 'Pattern Library', href: '/docs/pattern-library' },
			{ label: 'Explorer' },
		]}
	/>

	{#if view.projectionRefused}
		<p class="notice" role="alert">
			Maturity is unassessed: the verification projection does not belong to this registry ({view.projectionRefused[0]}).
		</p>
	{/if}

	<div class="layout" class:has-focus={focus !== null}>
		<aside class="finder" aria-label="Find a record">
			<form method="get" action="/docs/pattern-library/explorer" class="search" role="search">
				<label for="explorer-q" class="label">Search (the same ranking as search_patterns)</label>
				<div class="search-row">
					<Input id="explorer-q" name="q" type="search" value={view.filters.q} placeholder="e.g. background jobs" />
					<Button type="submit" variant="outline" size="sm">Search</Button>
				</div>
				{#if focus}<Input type="hidden" name="id" value={focus.id} />{/if}
				<Input type="hidden" name="view" value={view.perspective} />
				{#if view.filters.kind}<Input type="hidden" name="kind" value={view.filters.kind} />{/if}
				{#if view.filters.maturity}<Input type="hidden" name="maturity" value={view.filters.maturity} />{/if}
				{#if view.filters.group}<Input type="hidden" name="group" value={view.filters.group} />{/if}
			</form>

			<nav class="filters" aria-label="Filters">
				<div class="filter-row">
					<span class="label">Kind</span>
					<a href={href({ kind: null })} aria-current={view.filters.kind === '' ? 'true' : undefined}>all</a>
					{#each view.options.kinds as kind (kind)}
						<a href={href({ kind })} aria-current={view.filters.kind === kind ? 'true' : undefined}>{kind}</a>
					{/each}
				</div>
				<div class="filter-row">
					<span class="label">Maturity</span>
					<a href={href({ maturity: null })} aria-current={view.filters.maturity === '' ? 'true' : undefined}>all</a>
					{#each view.options.maturities as maturity (maturity)}
						<a href={href({ maturity })} aria-current={view.filters.maturity === maturity ? 'true' : undefined}
							>{maturity}</a
						>
					{/each}
				</div>
				<div class="filter-row">
					<span class="label">Group</span>
					<a href={href({ group: null })} aria-current={view.filters.group === '' ? 'true' : undefined}>all</a>
					{#each view.options.groups as group (group.id)}
						<a href={href({ group: group.id })} aria-current={view.filters.group === group.id ? 'true' : undefined}
							>{group.title}</a
						>
					{/each}
				</div>
			</nav>

			<p class="muted" aria-live="polite">
				{view.matched} of {view.total} records{view.filters.q ? ` match “${view.filters.q}”` : ''}.
			</p>
			<ul class="records results">
				{#each view.results as entry (entry.id)}<li>{@render record(entry.id)}</li>{/each}
			</ul>
			{#if view.results.length < view.matched}
				<a class="more" href={href({ all: '1' })}>Show all {view.matched}</a>
			{/if}
		</aside>

		<main class="detail">
			{#if view.notFound}
				<p class="notice" role="alert">No record has the id “{view.notFound}”. Ids are never aliased: search for it.</p>
			{/if}

			{#if !focus}
				<section aria-labelledby="overview-heading">
					<h2 id="overview-heading">Start from a hub</h2>
					<p class="muted">
						{view.overview.patterns.length} records build on, compose or specialize another; {view.overview.unconnected} stand alone. Pick a
						record to see it from each perspective. The whole graph is never drawn at once: every view is a focused subgraph around one record.
					</p>
					<ul class="records">
						{#each view.overview.hubs as hub (hub.id)}<li>{@render record(hub.id, `${hub.dependents} direct adopters`)}</li>{/each}
					</ul>
				</section>
			{:else}
				<header class="focus">
					<h2>{focus.title}</h2>
					<p class="badges">
						<code>{focus.id}</code>
						<Badge variant="outline">{focus.kind}</Badge>
						<Badge variant="secondary">{focus.tier}</Badge>
						<span title="Derived from evidence; not a quality score">maturity: <strong>{focus.maturity}</strong></span>
						<span>health: {focus.health}</span>
					</p>
					<p>{focus.summary}</p>
					<p class="links">
						<a href={focus.docsUrl}>Pattern page</a>
						<a href={href({ id: null, cond: [] })}>Back to the overview</a>
					</p>
				</header>

				<nav class="perspectives" aria-label="Perspectives">
					{#each view.perspectives as perspective (perspective.id)}
						<a href={href({ view: perspective.id })} aria-current={view.perspective === perspective.id ? 'page' : undefined}
							>{perspective.label}</a
						>
					{/each}
				</nav>
				<p class="muted question">{view.perspectives.find((p) => p.id === view.perspective)?.question}</p>

				{#if view.perspective === 'taxonomy' && focus.perspectives.taxonomy}
					{@const t = focus.perspectives.taxonomy}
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
				{:else if view.perspective === 'composition' && focus.perspectives.composition}
					{@const c = focus.perspectives.composition}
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
				{:else if view.perspective === 'dependencies' && focus.perspectives.dependencies}
					{@const d = focus.perspectives.dependencies}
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
				{:else if view.perspective === 'evidence' && focus.perspectives.evidence}
					{@const e = focus.perspectives.evidence}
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
								<span class="muted"><code>{inv.id}</code>{inv.inherited ? ' · inherited' : ''}{inv.by.length ? ` · by ${inv.by.join(', ')}` : ''}{inv.gap ? ` · gap: ${inv.gap}` : ''}</span>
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
								<dd><a href={link.href} rel={link.external ? 'noopener' : undefined}>{check.path}</a></dd>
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
				{:else if focus.perspectives.adoption}
					{@const a = focus.perspectives.adoption}
					<p class="muted">The planner's plan, as <code>recommend_emulation_plan</code> assembles it for this id. Settle a condition to see it change.</p>
					{#if a.conditions.length > 0}
						<h3>Conditions</h3>
						<ul class="plain">
							{#each a.conditions as condition (condition.id)}
								{@const others = view.conditions.filter((c) => c.id !== condition.id).map((c) => `${c.id}:${c.state}`)}
								<li>
									<code>{condition.id}</code> — {condition.when} · <strong>{condition.state}</strong>
									<a href={href({ cond: [...others, `${condition.id}:satisfied`] })}>satisfied</a>
									<a href={href({ cond: [...others, `${condition.id}:unsatisfied`] })}>unsatisfied</a>
									{#if condition.state !== 'unknown'}<a href={href({ cond: others })}>unknown</a>{/if}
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
				{/if}
			{/if}
		</main>
	</div>

	<BackLink href="/docs/pattern-library" label="Pattern Library" />
</PageContainer>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 20rem) minmax(0, 1fr);
		gap: var(--spacing-6);
		margin-bottom: var(--spacing-7);
	}
	.finder {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}
	.search-row {
		display: flex;
		gap: var(--spacing-2);
		align-items: center;
	}
	.label {
		font-size: var(--text-xs);
		color: var(--color-muted);
		font-weight: 600;
	}
	.filters {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}
	.filter-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		align-items: baseline;
		font-size: var(--text-sm);
	}
	.filter-row a,
	.perspectives a {
		color: var(--color-muted);
		text-decoration: none;
		padding: 0 var(--spacing-1);
		border-bottom: 2px solid transparent;
	}
	.filter-row a[aria-current],
	.perspectives a[aria-current] {
		color: var(--color-fg);
		border-bottom-color: var(--color-primary);
	}
	.perspectives {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
		padding-bottom: var(--spacing-2);
		margin-top: var(--spacing-4);
	}
	.question {
		margin-top: var(--spacing-2);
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
	.focus h2 {
		margin: 0 0 var(--spacing-2);
	}
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
		align-items: center;
		font-size: var(--text-sm);
	}
	.links {
		display: flex;
		gap: var(--spacing-4);
		font-size: var(--text-sm);
	}
	.links a,
	.facts a,
	.more {
		color: var(--color-primary);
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
	.plain a {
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
	@media (max-width: 860px) {
		.layout,
		.columns {
			grid-template-columns: minmax(0, 1fr);
		}
		.results {
			max-height: 40vh;
		}
		/* On a phone the selected record comes first; the finder follows it. */
		.has-focus .detail {
			order: -1;
		}
	}
</style>
