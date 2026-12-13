<script lang="ts">
import '#lib/components/composites/read-aloud/read-aloud.css';
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud, stopReadAloud } from '#lib/read-aloud/attach.ts';

let { data } = $props();
const copy = $derived(data.copy);
const first = $derived(data.perspectives[0].id);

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

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
</script>

<svelte:window onhashchange={follow} />

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
		compact
	/>

	<div class="assurance" bind:this={reading}>
		<blockquote class="credo" lang="en">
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
		{@html data.narrationTemplate}
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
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
	.assurance :global(.cell-label) {
		display: block;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}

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

	.assurance :global(section) {
		scroll-margin-top: 4rem;
	}
	.assurance :global(h2) {
		margin: var(--spacing-5) 0 var(--spacing-2);
		font-size: var(--text-lg);
	}
	.assurance :global(.read-aloud-head) {
		margin: var(--spacing-5) 0 var(--spacing-2);
	}
	.assurance :global(.read-aloud-head h2) {
		margin: 0;
	}
	.assurance :global(h3) {
		margin: var(--spacing-4) 0 var(--spacing-2);
		font-size: var(--text-base);
	}
	.assurance :global(p) {
		margin: 0 0 var(--spacing-3);
		max-width: 78ch;
	}
	.views :global(a),
	.further a {
		color: var(--color-primary);
	}
	.assurance :global(.muted) {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.assurance :global(code) {
		overflow-wrap: anywhere;
		font-size: 0.85em;
	}
	.assurance :global(.scroll) {
		overflow-x: auto;
	}
	.assurance :global(.plate) {
		margin: var(--spacing-3) 0 var(--spacing-4);
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
	}
	.assurance :global(.plate pre) {
		margin: var(--spacing-2) 0 0;
		overflow-x: auto;
		font-size: var(--text-sm);
		line-height: 1.6;
	}
	.assurance :global(.plate pre code) {
		overflow-wrap: normal;
		font-size: inherit;
	}
	.assurance :global(.quote) {
		margin: 0 0 var(--spacing-3);
		padding-left: var(--spacing-3);
		border-left: 3px solid var(--color-border);
		font-weight: 600;
		color: var(--color-heading);
		max-width: 72ch;
	}

	.assurance :global(.tag) {
		display: inline-block;
		margin-left: var(--spacing-1);
		padding: 0 var(--spacing-2);
		border: 1px solid var(--tag, var(--color-border));
		border-radius: var(--radius-sm);
		color: var(--tag, var(--color-muted));
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
	.assurance :global([data-kind='verification']) {
		--tag: var(--color-success);
	}
	.assurance :global([data-kind='validation']) {
		--tag: var(--color-primary);
	}
	.assurance :global([data-kind='both']),
	.assurance :global([data-kind='maturity']) {
		--tag: var(--color-warning);
	}

	.assurance :global(.terms),
	.assurance :global(.changes),
	.assurance :global(.ladder),
	.assurance :global(.levels),
	.assurance :global(.claims ul),
	.assurance :global(.records) {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.terms) {
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
	}
	.assurance :global(.terms li),
	.assurance :global(.changes li),
	.assurance :global(.ladder li),
	.assurance :global(.levels li),
	.assurance :global(.claims li) {
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-top: 3px solid var(--edge, var(--color-primary));
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.assurance :global(.term) {
		font-size: var(--text-base);
		color: var(--color-heading);
	}
	.assurance :global(.ask) {
		margin: var(--spacing-1) 0 var(--spacing-2);
		font-style: italic;
	}
	.assurance :global(dl) {
		margin: 0;
	}
	.assurance :global(dt) {
		margin-top: var(--spacing-2);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}
	.assurance :global(dd) {
		margin: 0;
	}

	.assurance :global(.changes) {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.assurance :global(.changes [data-level='low']) {
		--edge: var(--color-success);
	}
	.assurance :global(.changes [data-level='high']) {
		--edge: var(--color-warning);
	}

	.assurance :global(.ladder) {
		gap: var(--spacing-2);
	}
	.assurance :global(.levels) {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.assurance :global(.levels [data-level='essential']) {
		--edge: var(--color-success);
	}
	.assurance :global(.levels [data-level='optional']) {
		--edge: var(--color-warning);
	}
	.assurance :global(.levels p),
	.assurance :global(.claims p) {
		margin: var(--spacing-1) 0 0;
	}
	.assurance :global(.levels code) {
		font-size: var(--text-xs);
	}
	.assurance :global(.claims) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-4);
	}
	.assurance :global(.claims h4) {
		margin: 0 0 var(--spacing-2);
	}
	.assurance :global(.claims .tag:first-child) {
		margin-left: 0;
	}
	.assurance :global([data-status='deployed']),
	.assurance :global([data-status='tested']) {
		--tag: var(--color-success);
		--fill: var(--color-success);
	}
	.assurance :global([data-status='tested']) {
		--fill: color-mix(in srgb, var(--color-success) 50%, transparent);
	}
	.assurance :global([data-status='proposed']) {
		--tag: var(--color-warning);
		--fill: var(--color-warning);
	}
	.assurance :global(.status-stack) {
		display: flex;
		height: 0.75rem;
		margin: var(--spacing-2) 0 var(--spacing-1);
		border-radius: 2px;
		overflow: hidden;
	}
	.assurance :global(.status-stack span) {
		width: calc(var(--share, 0) * 100%);
		background: var(--fill);
	}
	.assurance :global(.ladder li p) {
		margin: var(--spacing-1) 0 0;
	}
	.assurance :global(.ladder .cell-label) {
		display: inline;
		margin-right: var(--spacing-1);
	}

	.assurance :global(.guide) {
		display: grid;
		gap: var(--spacing-2);
		max-width: 78ch;
		margin: 0;
		padding-left: var(--spacing-5);
	}

	.assurance :global(.records li) {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--spacing-1);
		font-size: var(--text-sm);
	}

	.assurance :global(.fit) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-4);
	}
	.assurance :global(.fit ul) {
		display: grid;
		gap: var(--spacing-1);
		margin: 0;
		padding-left: var(--spacing-4);
		font-size: var(--text-sm);
	}

	.assurance :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
	}
	.assurance :global(th),
	.assurance :global(td) {
		padding: var(--spacing-2);
		border-bottom: 1px solid var(--color-border);
		text-align: left;
		vertical-align: top;
	}
	.assurance :global(thead th) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
		border-bottom-color: var(--color-fg);
	}
	.assurance :global(tbody th) {
		font-weight: 600;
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
		.assurance :global(.changes),
		.assurance :global(.levels),
		.assurance :global(.claims),
		.assurance :global(.fit) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 720px) {
		.perspectives a {
			padding: var(--spacing-2) var(--spacing-3);
		}
		.numeral {
			display: none;
		}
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
