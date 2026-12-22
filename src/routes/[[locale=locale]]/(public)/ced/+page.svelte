<script lang="ts">
/**
 * Cost-Efficient Design: the public face of the `cost-efficient-design` principle, beside the
 * Ontology Atlas, as six perspectives on one discipline (`CED_PERSPECTIVES`). Each perspective is
 * drawn in the build (`+page.server.ts`, `_perspectives/`) and placed here as HTML, so this script
 * holds only the tabs and the lab; the canonical text is English and carries `lang="en"`.
 *
 * A perspective is a fragment of the one file (`/ced#flow`), never a query: switching costs no
 * request. Without script the fragment alone chooses what shows (`:target`), and every link still
 * works; with script the same fragment drives the tabs, and the lab and the amplification examples
 * load the first time their perspective opens.
 */

import '#lib/components/composites/read-aloud/read-aloud.css';
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud, stopReadAloud } from '#lib/read-aloud/attach.ts';

let { data } = $props();
const copy = $derived(data.copy.page);
const first = $derived(data.perspectives[0].id);

/** The perspective the address names: its own fragment, or one of the sections it holds. */
let current = $state('');
let scripted = $state(false);
/** Perspectives whose lazily loaded part has been asked for once; they keep it. */
let opened = $state<Record<string, boolean>>({});

function follow() {
	const id = decodeURIComponent(location.hash.slice(1));
	const target = id ? document.getElementById(id) : null;
	current = target?.closest('[data-perspective]')?.id ?? first;
	opened[current] = true;
	// A reading belongs to the perspective it started in.
	stopReadAloud();
}

$effect(() => {
	follow();
	scripted = true;
});

/** The page's lazily loaded parts share one chunk; without script, the drawn text stays. */
const parts = () => import('./_components/interactive.ts');

/** Read aloud: the controls the drawn perspectives carry (`+page.server.ts`), wired once. */
let reading = $state<HTMLElement>();
$effect(() => (reading ? attachReadAloud(reading) : undefined));
/** The header's whole reading reads the perspective in view. */
let whole = $state<HTMLElement>();
$effect(() => {
	const control = whole?.querySelector<HTMLElement>('[data-read-aloud]');
	if (control) control.dataset.readAloud = current || first;
});
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
</script>

<svelte:window onhashchange={follow} />

<PageContainer width="wide" class="pt-7">
	<div bind:this={reading}>
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
		compact
	>
		<div class="read-aloud-whole" bind:this={whole}>{@html data.wholeReading}</div>
	</PageHeader>

	<div class="ced">
		<blockquote class="credo" lang="en">
			<span class="label">{copy.credoLabel}</span>
			{data.credo}
		</blockquote>

		<nav class="perspectives" aria-label={copy.tabsAria}>
			{#each data.perspectives as perspective, index (perspective.id)}
				<a
					href="#{perspective.id}"
					title={perspective.question}
					data-for={perspective.id}
					aria-current={perspective.id === (current || first) ? 'true' : undefined}
				>
					<span class="numeral" aria-hidden="true">{NUMERALS[index]}</span>
					<span class="{perspective.icon} icon" aria-hidden="true"></span>
					<span class="name">{perspective.title}</span>
				</a>
			{/each}
		</nav>
		<noscript><p class="muted">{copy.tabsNote}</p></noscript>

		<div class="views" data-scripted={scripted ? 'true' : undefined}>
			{#each data.perspectives as perspective (perspective.id)}
				<section
					id={perspective.id}
					class="view"
					data-perspective
					data-on={perspective.id === (current || first) ? 'true' : undefined}
					aria-label={perspective.title}
				>
					<p class="question">{perspective.question}</p>
					{#if perspective.id === 'tradeoffs'}
						<section id="lab" aria-labelledby="lab-heading">
							<h2 id="lab-heading">{data.labTitle}</h2>
							{@html perspective.html}
							{#if opened.tradeoffs}
								{#await parts() then { CostLab }}
									<!-- Live, interactive: a reading of the perspective reads the drawn default above. -->
									<div class="lab-live" data-read-aloud-skip>
										<CostLab
											locale={data.locale}
											copy={data.copy.lab}
											prices={data.prices}
											records={data.labRecords}
											contractsHref={data.contractsHref}
										/>
									</div>
								{/await}
							{/if}
						</section>
					{:else}
						{@html perspective.html}
					{/if}
					{#if perspective.after}{@html perspective.after}{/if}
					{#if perspective.id === 'exposure'}
						<section id="amplification" aria-labelledby="amplification-heading">
							<h2 id="amplification-heading">{data.amplificationTitle}</h2>
							<p class="muted">{data.copy.amplification.intro}</p>
							{#if opened.exposure}
								{#await parts() then { AmplificationExamples }}
									<div data-read-aloud-skip>
									<AmplificationExamples
										locale={data.locale}
										copy={data.copy}
										prices={data.prices}
										examples={data.amplification}
										growth={data.growth}
										instanceLimit={data.instanceLimit}
									/>
									</div>
								{/await}
							{/if}
						</section>
					{/if}
				</section>
			{/each}
		</div>

		{@html data.references}
		{@html data.narrationTemplate}
	</div>
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	/* The perspectives are drawn in the build and placed as HTML, so their styles reach them as
	   :global under .ced; the vocabulary is shared: a plate is a drawing, a bar is a share of its
	   column, a tag says what kind of claim stands beside it. */
	.ced {
		--ced-static: var(--color-success);
		--ced-cached: var(--color-primary);
		--ced-dynamic: var(--color-warning);
	}

	.credo {
		max-width: 72ch;
		margin: var(--spacing-4) 0;
		padding: var(--spacing-3) var(--spacing-4);
		border-left: 3px solid var(--color-primary);
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--color-heading);
	}

	.label,
	.ced :global(.cell-label) {
		display: block;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}

	/* The tabs: the Atlas's perspective selector, a ruled strip with the current one inverted. */
	.perspectives {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		border: 1px solid var(--color-fg);
		border-radius: var(--radius-sm);
		background: var(--surface-1);
		overflow-x: auto;
		max-width: 100%;
	}
	.perspectives a {
		display: flex;
		flex: 1 0 auto;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-4);
		color: var(--color-body);
		text-decoration: none;
		font-size: var(--text-sm);
		white-space: nowrap;
	}
	.perspectives a + a {
		border-left: 1px solid var(--color-border);
	}
	.perspectives a:hover {
		background: color-mix(in srgb, var(--color-fg) 6%, transparent);
	}
	.perspectives a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}
	.perspectives a[aria-current='true'] {
		background: var(--color-fg);
		color: var(--color-bg);
	}
	.numeral {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.08em;
		opacity: 0.6;
		min-width: 1.4em;
	}
	.name {
		font-weight: 600;
		letter-spacing: 0.02em;
	}

	/* Without script the fragment chooses the view; with it, `data-on` does. A browser without
	   :has() shows every view in turn, which still reads. */
	.views:not([data-scripted]):has(:global(:target)) > .view:not(:target, :has(:global(:target))),
	.views:not([data-scripted]):not(:has(:global(:target))) > .view:not(:first-child),
	.views[data-scripted] > .view:not([data-on]) {
		display: none;
	}
	/* The tab of the targeted view, without script. (Svelte scopes a selector inside :has() to
	   this component, and the views' sections are drawn HTML: hence :global; :has() cannot nest.) */
	.ced:has(:global(.views:not([data-scripted]) > .view:not(:first-child):target), :global(.views:not([data-scripted]) > .view:not(:first-child) :target))
		a[data-for='overview'] {
		background: none;
		color: var(--color-body);
	}
	.ced:has(:global(.views:not([data-scripted]) > #flow:target), :global(.views:not([data-scripted]) > #flow :target)) a[data-for='flow'],
	.ced:has(:global(.views:not([data-scripted]) > #exposure:target), :global(.views:not([data-scripted]) > #exposure :target)) a[data-for='exposure'],
	.ced:has(:global(.views:not([data-scripted]) > #tradeoffs:target), :global(.views:not([data-scripted]) > #tradeoffs :target)) a[data-for='tradeoffs'],
	.ced:has(:global(.views:not([data-scripted]) > #contracts:target), :global(.views:not([data-scripted]) > #contracts :target)) a[data-for='contracts'],
	.ced:has(:global(.views:not([data-scripted]) > #evidence:target), :global(.views:not([data-scripted]) > #evidence :target)) a[data-for='evidence'] {
		background: var(--color-fg);
		color: var(--color-bg);
	}

	.view {
		padding-block: var(--spacing-4) var(--spacing-5);
		scroll-margin-top: 4rem;
	}
	.question {
		margin: 0 0 var(--spacing-4);
		font-style: italic;
		font-size: var(--text-sm);
		color: var(--color-body);
		max-width: 78ch;
	}

	.ced :global(section) {
		scroll-margin-top: 4rem;
	}
	.ced :global(h2) {
		margin: var(--spacing-5) 0 var(--spacing-2);
		font-size: var(--text-lg);
	}
	.ced :global(h3) {
		margin: var(--spacing-4) 0 var(--spacing-2);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.ced :global(p) {
		margin: 0 0 var(--spacing-3);
		max-width: 78ch;
	}
	.ced :global(a:not([data-for])) {
		color: var(--color-primary);
	}
	.ced :global(.muted) {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.ced :global(.lead) {
		font-size: var(--text-sm);
	}
	.ced :global(code) {
		overflow-wrap: anywhere;
		font-size: 0.85em;
	}
	.ced :global(.scroll) {
		overflow-x: auto;
	}

	/* A plate: a drawing in a ruled frame, as the Atlas's stage. */
	.ced :global(.plate) {
		position: relative;
		margin: var(--spacing-3) 0 var(--spacing-4);
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
	}
	.ced :global(.return) {
		display: flex;
		gap: var(--spacing-2);
		align-items: baseline;
		margin: var(--spacing-3) 0 0;
		padding-top: var(--spacing-3);
		border-top: 1px dashed var(--color-primary);
		color: var(--color-primary);
		font-size: var(--text-sm);
		max-width: none;
	}

	.ced :global(.loop) {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--spacing-5);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ced :global(.stage) {
		position: relative;
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-top: 3px solid var(--color-primary);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
	}
	.ced :global(.stage + .stage)::before {
		content: '→';
		position: absolute;
		left: calc(-1 * var(--spacing-5));
		top: var(--spacing-3);
		width: var(--spacing-5);
		text-align: center;
		color: var(--color-primary);
	}
	.ced :global(.stage-name) {
		display: flex;
		gap: var(--spacing-2);
		align-items: baseline;
		margin: 0 0 var(--spacing-2);
		font-weight: 700;
		text-transform: capitalize;
		color: var(--color-heading);
	}
	.ced :global(.stage-name .numeral) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		color: var(--color-muted);
	}
	.ced :global(.questions) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.ced :global(.questions summary) {
		cursor: pointer;
	}
	.ced :global(.questions details p) {
		margin: var(--spacing-1) 0 0;
	}
	.ced :global(.formula) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		align-items: center;
		max-width: none;
	}
	.ced :global(.term) {
		padding: var(--spacing-1) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-sm);
	}
	.ced :global(.term[data-design]) {
		border-color: var(--color-primary);
		color: var(--color-primary);
		font-weight: 600;
	}
	.ced :global(.op) {
		color: var(--color-muted);
	}

	/* System flow: layers top to bottom, the admission line between them, deliveries as lanes. */
	.ced :global(.layers) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ced :global(.layer) {
		display: grid;
		grid-template-columns: 11rem minmax(0, 1fr);
		gap: var(--spacing-1) var(--spacing-4);
		align-items: baseline;
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.ced :global(.layer > :not(.layer-name)) {
		grid-column: 2;
		margin: 0;
	}
	.ced :global(.layer-name) {
		grid-column: 1;
		grid-row: 1 / span 3;
		margin: 0;
		font-weight: 700;
		color: var(--color-heading);
	}
	.ced :global(.controls) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
		margin: var(--spacing-2) 0 0;
		padding: 0;
		list-style: none;
	}
	.ced :global(.controls li) {
		padding: 0 var(--spacing-2);
		border-left: 3px solid var(--color-primary);
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}
	.ced :global(.boundary) {
		display: flex;
		justify-content: space-between;
		gap: var(--spacing-3);
		padding: var(--spacing-1) 0;
		border-top: 2px dashed var(--color-warning);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.ced :global(.lanes) {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--spacing-2);
	}
	.ced :global(.lanes p) {
		margin: 0;
		padding: var(--spacing-2);
		border-top: 3px solid var(--lane);
		background: color-mix(in srgb, var(--lane) 7%, transparent);
	}
	.ced :global([data-delivery='static']) {
		--lane: var(--ced-static);
	}
	.ced :global([data-delivery='cached']) {
		--lane: var(--ced-cached);
	}
	.ced :global([data-delivery='dynamic']) {
		--lane: var(--ced-dynamic);
	}
	.ced :global(.lanes strong) {
		display: block;
	}

	.ced :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
	}
	.ced :global(th),
	.ced :global(td) {
		padding: var(--spacing-2);
		border-bottom: 1px solid var(--color-border);
		text-align: left;
		vertical-align: top;
	}
	.ced :global(thead th) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
		border-bottom-color: var(--color-fg);
	}
	.ced :global(tbody th) {
		font-weight: 600;
	}
	.ced :global(.bars td),
	.ced :global(.num) {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.ced :global(.bar) {
		display: block;
		height: 0.4rem;
		margin-bottom: var(--spacing-1);
		width: calc(var(--share, 0) * 100%);
		min-width: 1px;
		background: var(--lane, var(--color-primary));
		border-radius: 1px;
	}
	.ced :global(tr[data-phase='before'] .bar) {
		background: var(--color-warning);
	}
	.ced :global(.tag) {
		display: inline-block;
		padding: 0 var(--spacing-2);
		border: 1px solid var(--tag, var(--color-border));
		border-radius: var(--radius-sm);
		color: var(--tag, var(--color-muted));
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.ced :global([data-kind='observed']),
	.ced :global([data-kind='defect']),
	.ced :global([data-kind='refused']) {
		--tag: var(--color-error);
	}
	.ced :global([data-kind='local']),
	.ced :global([data-kind='enforced']),
	.ced :global([data-kind='open']),
	.ced :global([data-kind='measured']),
	.ced :global([data-kind='tested']),
	.ced :global([data-kind='deployed']) {
		--tag: var(--color-success);
	}
	.ced :global([data-kind='audit']),
	.ced :global([data-kind='adoption']),
	.ced :global([data-kind='shared']),
	.ced :global([data-kind='bounded']),
	.ced :global([data-kind='estimated']),
	.ced :global([data-kind='implemented']) {
		--tag: var(--color-primary);
	}
	.ced :global([data-kind='unknown']),
	.ced :global([data-kind='outside']),
	.ced :global([data-kind='illustrated']),
	.ced :global([data-kind='proposed']) {
		--tag: var(--color-warning);
	}
	.ced :global(.allocation th span),
	.ced :global(.allocation td span.muted) {
		display: block;
		font-weight: 400;
		font-size: var(--text-xs);
	}

	/* Cost exposure: the map, findings as pips, growth classes as a ladder. */
	.ced :global(.map th[scope='row'] a) {
		display: block;
		font-weight: 400;
		font-size: var(--text-xs);
	}
	.ced :global(.record) {
		display: block;
	}
	.ced :global(.contract) {
		display: block;
		overflow-wrap: normal;
		white-space: nowrap;
	}
	.ced :global(.ladder .growth) {
		white-space: normal;
	}
	.ced :global(.growth) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		white-space: nowrap;
	}
	.ced :global(.growth[data-defect]) {
		color: var(--color-error);
		font-weight: 600;
	}
	.ced :global(.pips) {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
		cursor: pointer;
	}
	.ced :global(.pip) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 1.6rem;
		height: 1.25rem;
		padding: 0 3px;
		border: 1px solid var(--pip);
		border-radius: var(--radius-sm);
		color: var(--pip);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
	}
	.ced :global(.pip[data-state='fixed']) {
		--pip: var(--color-success);
	}
	.ced :global(.pip[data-state='accepted']) {
		--pip: var(--color-warning);
	}
	.ced :global(.pip[data-state='open']) {
		--pip: var(--color-error);
	}
	.ced :global(.pip[data-severity='critical']),
	.ced :global(.pip[data-severity='high']) {
		font-weight: 700;
		border-width: 2px;
	}
	.ced :global(.finding-list) {
		display: grid;
		gap: var(--spacing-2);
		margin: var(--spacing-2) 0 0;
		padding: 0;
		list-style: none;
		white-space: normal;
		min-width: 18rem;
	}
	.ced :global(.legend) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
		align-items: center;
		margin-top: var(--spacing-2);
		max-width: none;
	}
	.ced :global(.ladder) {
		display: grid;
		gap: var(--spacing-1);
		margin: 0 0 var(--spacing-3);
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.ced :global(.ladder li) {
		display: grid;
		grid-template-columns: 17rem minmax(0, 3fr) minmax(0, 2fr);
		gap: var(--spacing-3);
		margin-left: calc(var(--rung) * var(--spacing-3));
		padding: var(--spacing-2) var(--spacing-3);
		border-left: 3px solid var(--color-success);
		background: color-mix(in srgb, var(--color-fg) 3%, transparent);
	}
	.ced :global(.ladder li[data-defect]) {
		border-left-color: var(--color-error);
	}

	/* Contracts: lanes of declared → where → held true by. */
	.ced :global(.lane) {
		margin-top: var(--spacing-3);
	}
	.ced :global(.lane ol) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ced :global(.contract-row) {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--spacing-4);
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-left: 3px solid var(--color-success);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.ced :global(.contract-head) {
		margin: var(--spacing-3) 0 0;
		max-width: none;
		border: 0;
		background: none;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.ced :global(.contract-row:not(.contract-head) .cell-label) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.ced :global(.beyond) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-4);
		margin-top: var(--spacing-4);
		padding-top: var(--spacing-3);
		border-top: 1px dashed var(--color-border);
		font-size: var(--text-sm);
	}
	.ced :global(.control > .tag) {
		margin-bottom: 0;
	}

	/* Evidence: a stacked bar of the findings' states. */
	.ced :global(.evidence) {
		margin-bottom: var(--spacing-4);
	}
	.ced :global(.stack) {
		display: flex;
		height: 0.75rem;
		max-width: 40rem;
		overflow: hidden;
		border-radius: var(--radius-sm);
	}
	.ced :global(.stack span) {
		flex: var(--share) 0 0;
		background: var(--pip);
	}
	.ced :global(.stack [data-state='fixed']),
	.ced :global(.stack-key [data-state='fixed']) {
		--pip: var(--color-success);
	}
	.ced :global(.stack [data-state='accepted']) {
		--pip: var(--color-warning);
	}
	.ced :global(.stack [data-state='open']) {
		--pip: var(--color-error);
	}
	.ced :global(.stack-key) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
		margin: var(--spacing-2) 0 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}

	/* Trade-offs: the drawn default gives way to the live lab once it has loaded. */
	.ced :global(.view:has(.lab-live) .lab-static) {
		display: none;
	}

	.ced :global(.records),
	.ced :global(.docs) {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ced :global(.records) {
		grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
	}
	.ced :global(.layers) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0 0 var(--spacing-3);
		padding: 0;
		list-style: none;
	}
	.ced :global(.layers li) {
		margin-inline-start: min(calc(var(--depth, 0) * var(--spacing-4)), 20%);
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-inline-start: 4px solid var(--tag, var(--color-border));
		border-radius: var(--radius-sm);
	}
	.ced :global(.layers p) {
		margin: var(--spacing-1) 0 0;
		font-size: var(--text-sm);
	}
	.ced :global(.layers .tag) {
		margin-inline-start: var(--spacing-2);
	}
	.ced :global(.records p) {
		margin: var(--spacing-1) 0 0;
		font-size: var(--text-sm);
	}
	.ced :global(.records .muted),
	.ced :global(.docs .muted) {
		margin-left: var(--spacing-2);
	}
	.ced :global(.guidance) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-5);
	}
	.ced :global(#patterns) {
		margin-top: var(--spacing-5);
		border-top: 1px solid var(--color-border);
	}

	@media (max-width: 900px) {
		.ced :global(.loop),
		.ced :global(.lanes),
		.ced :global(.beyond),
		.ced :global(.guidance),
		.ced :global(.contract-row) {
			grid-template-columns: minmax(0, 1fr);
		}
		.ced :global(.stage + .stage)::before {
			content: '↓';
			left: 0;
			right: 0;
			top: calc(-1 * var(--spacing-5));
			width: auto;
		}
		.ced :global(.contract-head) {
			display: none;
		}
		.ced :global(.contract-row:not(.contract-head) .cell-label) {
			position: static;
			width: auto;
			height: auto;
			clip-path: none;
		}
		.ced :global(.layer) {
			grid-template-columns: minmax(0, 1fr);
		}
		.ced :global(.layer > :not(.layer-name)),
		.ced :global(.layer-name) {
			grid-column: 1;
			grid-row: auto;
		}
		.ced :global(.ladder li) {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--spacing-1);
			margin-left: calc(var(--rung) * var(--spacing-2));
		}
	}
	@media (max-width: 720px) {
		.perspectives a {
			padding: var(--spacing-2) var(--spacing-3);
		}
		.numeral {
			display: none;
		}
		/* A phone shows the six as icons and names only the current one (the rest keep their names for a screen reader). */
		.perspectives a:not([aria-current='true']) .name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>
