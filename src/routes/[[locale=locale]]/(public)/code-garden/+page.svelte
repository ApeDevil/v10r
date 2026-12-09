<script lang="ts">
/**
 * Self-Expressive Code Garden: the public face of the Self-Expressive Project doctrine, beside the
 * Ontology and Cost Efficiency, as six perspectives (`perspectives.ts`). Each is drawn in the build
 * (`+page.server.ts`, `_perspectives/`) and placed here as HTML, so this script holds only the tabs;
 * the doctrine is quoted in English from its canonical page and carries `lang="en"`.
 *
 * A perspective is a fragment of the one file (`/code-garden#health`), never a query: switching costs
 * no request. Without script the fragment alone chooses what shows (`:target`), and with none every
 * link still works; with script the same fragment drives the tabs. Nothing here moves on its own, so
 * there is no motion to reduce.
 *
 * Read aloud (`reading-targets.ts`): the introduction and the prose sections carry a control; the
 * script reveals them, and the narration loads only when a reader first starts one. Changing the
 * perspective or leaving the page stops it.
 */

import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud, stopReadAloud } from '#lib/read-aloud/attach.ts';
import { GARDEN_INTRO_TARGETS } from './reading-targets.ts';

let { data } = $props();
const copy = $derived(data.copy);
const first = $derived(data.perspectives[0].id);

/** The perspective the address names: its own fragment, or one of the sections it holds. */
let current = $state('');
let scripted = $state(false);
let reading: HTMLElement | undefined = $state();

function follow() {
	const id = decodeURIComponent(location.hash.slice(1));
	const target = id ? document.getElementById(id) : null;
	current = target?.closest('[data-perspective]')?.id ?? first;
	stopReadAloud();
}

$effect(() => {
	follow();
	scripted = true;
});

$effect(() => (reading ? attachReadAloud(reading) : undefined));

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
</script>

<svelte:window onhashchange={follow} />

<PageContainer width="wide" class="pt-7">
	<div bind:this={reading}>
	<div id="garden-intro">
		<PageHeader
			title={copy.title}
			description={copy.description}
			breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
			compact
		>
			<ReadAloud target={GARDEN_INTRO_TARGETS} labels={data.readAloudIntro} />
		</PageHeader>
	</div>

	<div class="garden">
		<blockquote id="garden-credo" class="credo" lang="en">
			<span class="label" data-read-aloud-skip>{copy.credoLabel}</span>
			{data.credo}
		</blockquote>

		<nav class="perspectives" aria-label={copy.tabsAria}>
			{#each data.perspectives as perspective, index (perspective.id)}
				<a
					href="#{perspective.id}"
					title={perspective.question}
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
					{@html perspective.html}
				</section>
			{/each}
		</div>

		{#if data.further.length > 0}
			<section class="further" aria-labelledby="further-heading">
				<h2 id="further-heading">{copy.furtherHeading}</h2>
				<ul>
					{#each data.further as doc (doc.href)}
						<li><a href={doc.href}>{doc.title}</a></li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	/* The perspectives are drawn in the build and placed as HTML, so their styles reach them as
	   :global under .garden. The vocabulary follows /ced: a plate is a drawing in a ruled frame, a
	   tag says what kind of claim stands beside it. */
	.credo {
		max-width: 72ch;
		margin: var(--spacing-4) 0;
		padding: var(--spacing-3) var(--spacing-4);
		border-left: 3px solid var(--color-success);
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--color-heading);
	}

	.label,
	.garden :global(.cell-label) {
		display: block;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}

	/* The tabs: a ruled strip with the current one inverted, as on /ced. */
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

	.garden :global(section) {
		scroll-margin-top: 4rem;
	}
	.garden :global(h2) {
		margin: var(--spacing-5) 0 var(--spacing-2);
		font-size: var(--text-lg);
	}
	.garden :global(.read-aloud-head) {
		margin: var(--spacing-5) 0 var(--spacing-2);
	}
	.garden :global(h3) {
		margin: 0;
		font-size: var(--text-base);
	}
	.garden :global(p) {
		margin: 0 0 var(--spacing-3);
		max-width: 78ch;
	}
	.views :global(a),
	.further a {
		color: var(--color-primary);
	}
	.garden :global(.muted) {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.garden :global(code) {
		overflow-wrap: anywhere;
		font-size: 0.85em;
	}
	.garden :global(.scroll) {
		overflow-x: auto;
	}
	.garden :global(.plate) {
		margin: var(--spacing-3) 0 var(--spacing-4);
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
	}
	.garden :global(.return) {
		display: flex;
		gap: var(--spacing-2);
		align-items: baseline;
		margin: var(--spacing-3) 0 0;
		padding-top: var(--spacing-3);
		border-top: 1px dashed var(--color-success);
		color: var(--color-success);
		font-size: var(--text-sm);
		max-width: none;
	}

	/* Tags: what kind of claim stands beside them. */
	.garden :global(.tag) {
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
	.garden :global([data-kind='gate']),
	.garden :global([data-kind='measured']),
	.garden :global([data-kind='repository']) {
		--tag: var(--color-success);
	}
	.garden :global([data-kind='review']) {
		--tag: var(--color-primary);
	}
	.garden :global([data-kind='illustrative']),
	.garden :global([data-kind='reported']) {
		--tag: var(--color-warning);
	}

	/* Philosophy: the three disciplines side by side, the facets as beds. */
	.garden :global(.triad),
	.garden :global(.beds),
	.garden :global(.kinds),
	.garden :global(.cycle) {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.garden :global(.triad) {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.garden :global(.triad li),
	.garden :global(.beds li),
	.garden :global(.kinds li) {
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-top: 3px solid var(--color-success);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.garden :global(.triad li:not([data-here])) {
		border-top-color: var(--color-border);
	}
	.garden :global(.triad p),
	.garden :global(.beds p),
	.garden :global(.kinds p),
	.garden :global(.cycle p) {
		margin: var(--spacing-1) 0 var(--spacing-2);
	}
	.garden :global(.beds) {
		grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
	}
	.garden :global(.quote) {
		margin: 0 0 var(--spacing-3);
		padding-left: var(--spacing-3);
		border-left: 3px solid var(--color-border);
		font-weight: 600;
		color: var(--color-heading);
		max-width: 72ch;
	}

	/* Structure: the levels indent as they narrow; the graph is a plate. */
	.garden :global(.levels) {
		display: grid;
		gap: var(--spacing-1);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.garden :global(.levels li) {
		display: grid;
		grid-template-columns: 7rem minmax(0, 18rem) minmax(0, 1fr);
		gap: var(--spacing-3);
		align-items: baseline;
		margin-left: calc(var(--rung) * var(--spacing-4));
		padding: var(--spacing-2) var(--spacing-3);
		border-left: 3px solid var(--color-success);
		background: color-mix(in srgb, var(--color-fg) 3%, transparent);
	}
	.garden :global(.level-name) {
		font-weight: 700;
		color: var(--color-heading);
	}
	.garden :global(.graph) {
		display: block;
		width: 100%;
		max-width: 720px;
		height: auto;
		margin-bottom: var(--spacing-3);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 13px;
	}
	.garden :global(.graph rect) {
		fill: var(--color-bg);
		stroke: var(--color-border);
	}
	.garden :global(.graph [data-owner] rect) {
		stroke: var(--color-success);
		stroke-width: 2;
	}
	.garden :global(.graph text) {
		fill: var(--color-body);
	}
	.garden :global(.graph .edge) {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 1.5;
	}
	.garden :global(.graph .arrowhead) {
		fill: var(--color-muted);
	}
	.garden :global(.edges) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.garden :global(.edges .muted) {
		display: block;
	}

	/* Knowledge: four kinds. */
	.garden :global(.kinds) {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}

	/* Expression: before and after side by side, the four questions under them. */
	.garden :global(.example) {
		margin: var(--spacing-4) 0;
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
	}
	.garden :global(.example > .tag) {
		margin-top: var(--spacing-1);
	}
	.garden :global(.pair) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-3);
		margin: var(--spacing-3) 0;
	}
	.garden :global(.pair figure) {
		margin: 0;
		min-width: 0;
		border-top: 3px solid var(--side);
	}
	.garden :global(.pair [data-side='before']) {
		--side: var(--color-warning);
	}
	.garden :global(.pair [data-side='after']) {
		--side: var(--color-success);
	}
	.garden :global(.pair figcaption) {
		padding: var(--spacing-1) 0;
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-muted);
	}
	.garden :global(.pair pre) {
		margin: 0;
		padding: var(--spacing-3);
		overflow-x: auto;
		background: var(--surface-1);
		border-radius: var(--radius-sm);
		font-size: var(--text-xs);
		line-height: 1.5;
		tab-size: 2;
	}
	.garden :global(.pair pre code) {
		overflow-wrap: normal;
		font-size: inherit;
	}
	.garden :global(.facets) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-2) var(--spacing-4);
		margin: 0;
		font-size: var(--text-sm);
	}
	.garden :global(.facets dt) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}
	.garden :global(.facets dd) {
		margin: 0;
	}

	/* Cultivation: the stages as a cycle. */
	.garden :global(.cycle) {
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: var(--spacing-4);
	}
	.garden :global(.stage) {
		position: relative;
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-top: 3px solid var(--color-success);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.garden :global(.stage + .stage)::before {
		content: '→';
		position: absolute;
		left: calc(-1 * var(--spacing-4));
		top: var(--spacing-3);
		width: var(--spacing-4);
		text-align: center;
		color: var(--color-success);
	}
	.garden :global(.stage-name) {
		display: flex;
		gap: var(--spacing-2);
		align-items: baseline;
		font-weight: 700;
		color: var(--color-heading);
	}
	.garden :global(.stage-name .numeral) {
		font-size: var(--text-xs);
		font-weight: 500;
		color: var(--color-muted);
	}

	/* Tables and figures. */
	.garden :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
	}
	.garden :global(th),
	.garden :global(td) {
		padding: var(--spacing-2);
		border-bottom: 1px solid var(--color-border);
		text-align: left;
		vertical-align: top;
	}
	.garden :global(thead th) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
		border-bottom-color: var(--color-fg);
	}
	.garden :global(tbody th) {
		font-weight: 600;
	}
	.garden :global(.figures) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0 0 var(--spacing-3);
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.garden :global(.figures .tag) {
		margin-right: var(--spacing-2);
	}
	.garden :global(.figures strong) {
		font-variant-numeric: tabular-nums;
	}

	.further {
		margin-top: var(--spacing-5);
		border-top: 1px solid var(--color-border);
	}
	.further ul {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (max-width: 900px) {
		.garden :global(.triad),
		.garden :global(.kinds),
		.garden :global(.cycle),
		.garden :global(.pair),
		.garden :global(.facets) {
			grid-template-columns: minmax(0, 1fr);
		}
		.garden :global(.stage + .stage)::before {
			content: '↓';
			left: 0;
			right: 0;
			top: calc(-1 * var(--spacing-4));
			width: auto;
		}
		.garden :global(.levels li) {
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
