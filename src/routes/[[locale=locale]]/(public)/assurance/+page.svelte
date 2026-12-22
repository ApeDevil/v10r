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
/** The header's whole reading reads the perspective in view. */
let whole = $state<HTMLElement>();
$effect(() => {
	const control = whole?.querySelector<HTMLElement>('[data-read-aloud]');
	if (control) control.dataset.readAloud = current || first;
});

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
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

	<div class="assurance">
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
	.assurance :global(:is(.claims, .status-stack) [data-status]) {
		--tag: var(--color-success);
		--fill: var(--color-success);
	}
	.assurance :global(:is(.claims, .status-stack) :is([data-status='deployed'], [data-status='enabled'])) {
		--fill: color-mix(in srgb, var(--color-success) 75%, transparent);
	}
	.assurance :global(:is(.claims, .status-stack) :is([data-status='tested'], [data-status='implemented'])) {
		--fill: color-mix(in srgb, var(--color-success) 50%, transparent);
	}
	.assurance :global(:is(.claims, .status-stack) [data-status='proposed']) {
		--tag: var(--color-warning);
		--fill: var(--color-warning);
	}
	.assurance :global(:is(.claims, .status-stack) [data-status='unknown']) {
		--tag: var(--color-muted);
		--fill: var(--color-muted);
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

	.assurance :global(.figure) {
		margin: var(--spacing-3) 0 var(--spacing-4);
	}
	.assurance :global(.figure > figcaption) {
		max-width: 78ch;
		margin-top: var(--spacing-2);
		font-size: var(--text-sm);
		color: var(--color-body);
	}
	.assurance :global(.chips) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1);
		margin: var(--spacing-1) 0 0;
	}
	.assurance :global(.chips .tag),
	.assurance :global(.kinds .tag),
	.assurance :global(.pyramid .tag) {
		margin-left: 0;
		white-space: normal;
		background: var(--color-bg);
	}
	.assurance :global(.kinds) {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--spacing-1);
	}
	.assurance :global(.vmodel .tag[data-kind='validation']),
	.assurance :global(.strategy .tag[data-kind='validation']) {
		border-style: dashed;
	}
	.assurance :global(.vmodel .tag[data-kind='both']),
	.assurance :global(.strategy .tag[data-kind='both']) {
		border-style: double;
		border-width: 3px;
	}

	.assurance :global(.vmodel),
	.assurance :global(.strategy),
	.assurance :global(.gsn) {
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		background: var(--surface-1);
	}
	.assurance :global(.vmodel ol) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.vmodel li) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 6.5rem minmax(0, 1fr);
		align-items: center;
		padding-inline: calc(var(--depth) * 4.5%);
		font-size: var(--text-sm);
	}
	.assurance :global(.v-define),
	.assurance :global(.v-check),
	.assurance :global(.v-base strong) {
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-left: 3px solid var(--color-fg);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
	}
	.assurance :global(.v-check) {
		border-left-width: 1px;
		border-right: 3px solid var(--color-success);
	}
	.assurance :global([data-relation='validates'] .v-check) {
		border-right-color: var(--color-primary);
		border-right-style: dashed;
	}
	.assurance :global(.v-link) {
		padding-bottom: var(--spacing-1);
		border-bottom: 2px solid var(--color-success);
		text-align: center;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.assurance :global([data-relation='validates'] .v-link) {
		border-bottom-style: dashed;
		border-bottom-color: var(--color-primary);
	}
	.assurance :global(.vmodel li.v-base) {
		grid-template-columns: minmax(0, 1fr);
		justify-items: center;
	}
	.assurance :global(.v-arms) {
		display: flex;
		justify-content: space-between;
		max-width: none;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}
	.assurance :global(.v-iterate) {
		margin: var(--spacing-3) 0 var(--spacing-1);
		font-size: var(--text-sm);
	}

	.assurance :global(.strategy) {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: var(--spacing-4);
	}
	.assurance :global(.strategy > .muted) {
		grid-column: 1 / -1;
		margin: 0;
	}
	.assurance :global(.pyramid-frame) {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--spacing-2);
	}
	.assurance :global(.axis) {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		margin: 0;
		padding-right: var(--spacing-2);
		border-right: 1px solid var(--color-border);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		color: var(--color-muted);
		max-width: 7rem;
	}
	.assurance :global(.pyramid) {
		display: grid;
		gap: 3px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.pyramid li) {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-content: center;
		gap: var(--spacing-1);
		min-height: 3.5rem;
		margin-inline: auto;
		padding: var(--spacing-2) 12%;
		clip-path: polygon(10% 0, 90% 0, 100% 100%, 0 100%);
		background: color-mix(in srgb, var(--color-primary) var(--tint), var(--color-bg));
	}
	.assurance :global(.pyramid [data-band='few']) {
		width: 58%;
		--tint: 28%;
	}
	.assurance :global(.pyramid [data-band='middle']) {
		width: 80%;
		--tint: 18%;
	}
	.assurance :global(.pyramid [data-band='many']) {
		width: 100%;
		--tint: 10%;
	}
	.assurance :global(.beside) {
		display: grid;
		align-content: start;
		gap: var(--spacing-3);
	}
	.assurance :global(.beside > div) {
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px dashed var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
	}
	.assurance :global(.beside ul) {
		margin: var(--spacing-1) 0 0;
		padding-left: var(--spacing-4);
		font-size: var(--text-sm);
	}
	.assurance :global(.illustrative) {
		font-weight: 600;
	}
	.assurance :global(details) {
		margin: 0 0 var(--spacing-3);
	}
	.assurance :global(summary) {
		cursor: pointer;
		color: var(--color-primary);
		font-size: var(--text-sm);
	}

	.assurance :global(.gsn) {
		display: grid;
		gap: var(--spacing-3);
	}
	.assurance :global(.gsn-top) {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: var(--spacing-3);
		align-items: center;
	}
	.assurance :global(.gsn-node) {
		position: relative;
		margin: 0;
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-fg);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.assurance :global(.gsn-node .cell-label) {
		margin-bottom: var(--spacing-1);
	}
	.assurance :global(.gsn [data-node='argument']) {
		margin-inline: 4%;
		padding-inline: 6%;
		border: 0;
		clip-path: polygon(3% 0, 100% 0, 97% 100%, 0 100%);
		background: color-mix(in srgb, var(--color-fg) 10%, var(--color-bg));
	}
	.assurance :global(.gsn [data-node='context']) {
		border-color: var(--color-border);
		border-radius: 2rem;
		padding-inline: var(--spacing-4);
	}
	.assurance :global(.gsn [data-node='evidence']) {
		border-style: double;
		border-width: 3px;
		border-radius: 50% / 2rem;
		padding-inline: var(--spacing-5);
		text-align: center;
	}
	.assurance :global(.gsn-claims),
	.assurance :global(.gsn-evidence) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.gsn-claims) {
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
	}
	.assurance :global(.gsn-claims .trace) {
		display: block;
		margin-top: var(--spacing-1);
	}

	.assurance :global(.trace) {
		color: var(--color-body);
	}
	.assurance :global(.trace > [aria-hidden]) {
		color: var(--mark, var(--color-muted));
		font-weight: 700;
	}
	.assurance :global(.trace[data-status='verified']) {
		--mark: var(--color-success);
	}
	.assurance :global(.trace[data-status='partial']),
	.assurance :global(.trace[data-status='stale']) {
		--mark: var(--color-warning);
	}
	.assurance :global(.trace[data-status='failing']) {
		--mark: var(--color-error);
	}
	.assurance :global(td.trace[data-status='na']) {
		color: var(--color-muted);
	}
	.assurance :global(.matrix th[scope='row']) {
		font-weight: 500;
		min-width: 16rem;
	}
	.assurance :global(.trace-legend) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		margin-top: var(--spacing-2);
		font-size: var(--text-sm);
	}

	.assurance :global(.space-figure),
	.assurance :global(.proofmap) {
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		background: var(--surface-1);
	}
	.assurance :global(.spaces) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.assurance :global(.spaces p) {
		margin: var(--spacing-1) 0 0;
	}
	.assurance :global(.space),
	.assurance :global(.space-legend) {
		--dot: radial-gradient(circle, var(--color-primary) 2.5px, transparent 3px);
		--fill: color-mix(in srgb, var(--color-primary) 30%, var(--color-bg));
	}
	.assurance :global(.space) {
		position: relative;
		aspect-ratio: 5 / 3;
		margin-top: var(--spacing-1);
		border: 1px solid var(--color-fg);
		border-right: 2px dotted var(--color-muted);
		background: var(--color-bg);
		overflow: hidden;
	}
	.assurance :global(.space)::before,
	.assurance :global(.space)::after {
		content: '';
		position: absolute;
		inset: 18% auto auto 7%;
		width: 37%;
		height: 56%;
		border: 1px solid var(--color-fg);
		border-radius: var(--radius-sm);
	}
	.assurance :global([data-mode='examples'] .space) {
		background:
			var(--dot) 9% 28% / 12px 12px no-repeat,
			var(--dot) 22% 66% / 12px 12px no-repeat,
			var(--dot) 34% 30% / 12px 12px no-repeat,
			var(--color-bg);
	}
	.assurance :global([data-mode='generated'] .space) {
		background:
			var(--dot) 0 0 / 19px 15px,
			var(--dot) 9px 8px / 23px 17px,
			var(--color-bg);
	}
	.assurance :global([data-mode='generated'] .space)::after,
	.assurance :global([data-mode='exhaustive'] .space)::after {
		inset: 3% 2% auto auto;
		width: 28%;
		height: 38%;
		border: 1px dashed var(--color-muted);
		background: var(--color-bg);
	}
	.assurance :global([data-mode='exhaustive'] .space)::before {
		background: var(--fill);
	}
	.assurance :global([data-mode='exhaustive'] .space)::after {
		inset: 18% auto auto 48%;
		width: 13%;
		height: 56%;
		background: none;
	}
	.assurance :global([data-mode='examples'] .space)::after {
		display: none;
	}
	.assurance :global([data-mode='proof'] .space) {
		background: linear-gradient(var(--fill), var(--fill)) 3% 6% / 76% 88% no-repeat, var(--color-bg);
	}
	.assurance :global([data-mode='proof'] .space)::before {
		inset: 34% 3% auto auto;
		width: 63%;
		height: 60%;
		border: 2px solid var(--color-fg);
	}
	.assurance :global([data-mode='proof'] .space)::after {
		inset: 6% auto auto 3%;
		width: 76%;
		height: 88%;
		border: 2px dashed var(--color-primary);
	}
	.assurance :global(.space-legend) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		margin: var(--spacing-3) 0 var(--spacing-1);
		font-size: var(--text-sm);
	}
	.assurance :global(.space-legend [data-mark])::before {
		content: '';
		display: inline-block;
		width: 1.1em;
		height: 0.8em;
		margin-right: var(--spacing-1);
		vertical-align: -0.05em;
		border: 1px solid var(--color-fg);
	}
	.assurance :global([data-mark='domain'])::before {
		background: var(--fill);
	}
	.assurance :global([data-mark='model'])::before {
		border: 2px dashed var(--color-primary);
	}
	.assurance :global([data-mark='code'])::before {
		border-width: 2px;
	}
	.assurance :global(.tag[data-kind='sufficient']) {
		border-color: var(--color-success);
		border-width: 2px;
	}

	.assurance :global(.proofmap) {
		display: grid;
		gap: var(--spacing-3);
		font-size: var(--text-sm);
	}
	.assurance :global(.pm-node),
	.assurance :global(.pm-end) {
		display: grid;
		align-content: start;
		gap: var(--spacing-1);
		height: 100%;
		margin: 0;
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
	}
	.assurance :global(.pm-end) {
		border-style: dashed;
	}
	.assurance :global(.pm-zone) {
		padding: var(--spacing-2) var(--spacing-3) var(--spacing-3);
		border: 2px solid var(--color-fg);
		border-radius: var(--radius-sm);
	}
	.assurance :global(.pm-zone[data-zone='model']) {
		border-style: dashed;
		border-color: var(--color-primary);
		background: color-mix(in srgb, var(--color-primary) 8%, var(--color-bg));
	}
	.assurance :global(.pm-zone > .cell-label) {
		margin: 0 0 var(--spacing-2);
	}
	.assurance :global(.pm-chain) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
		gap: var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.pm-chain li) {
		position: relative;
	}
	.assurance :global(.pm-chain li + li)::before {
		content: '→';
		position: absolute;
		top: 40%;
		left: calc(-1 * var(--spacing-4));
		width: var(--spacing-4);
		text-align: center;
		color: var(--color-primary);
		font-weight: 700;
	}
	.assurance :global(.pm-fails) {
		margin: var(--spacing-1) 0 0;
		padding-top: var(--spacing-1);
		border-top: 1px dashed var(--color-border);
		color: var(--color-muted);
	}
	.assurance :global(.pm-link) {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: var(--spacing-3);
		margin-inline: 8%;
	}
	.assurance :global(.pm-arrow) {
		font-size: var(--text-lg);
		font-weight: 700;
		color: var(--color-warning);
	}
	.assurance :global([data-node='linkage']) {
		border: 2px dashed var(--color-warning);
	}
	.assurance :global([data-node='trusted']) {
		border: 0;
		border-top: 4px double var(--color-fg);
		border-radius: 0;
		background: var(--surface-1);
	}

	.assurance :global(.proportion th[scope='rowgroup']) {
		padding-top: var(--spacing-3);
		border-bottom-color: var(--color-fg);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.assurance :global(.proportion thead th) {
		min-width: 8rem;
		text-transform: none;
		letter-spacing: 0;
		font-family: inherit;
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--color-heading);
	}
	.assurance :global(.proportion th[scope='row']) {
		position: sticky;
		left: 0;
		z-index: 1;
		min-width: 9rem;
		background: var(--color-bg);
	}
	.assurance :global(.rp) {
		white-space: nowrap;
	}
	.assurance :global(.rp > [aria-hidden]) {
		color: var(--mark);
		font-weight: 700;
	}
	.assurance :global(.rp[data-mark='raises']) {
		--mark: var(--color-warning);
		background: color-mix(in srgb, var(--color-warning) 10%, transparent);
	}
	.assurance :global(.rp[data-mark='floor']) {
		--mark: var(--color-muted);
		background: var(--surface-1);
	}
	.assurance :global(.rp[data-mark='added']) {
		--mark: var(--color-success);
		background: color-mix(in srgb, var(--color-success) 12%, transparent);
	}
	.assurance :global(.proportion tfoot th),
	.assurance :global(.proportion tfoot td) {
		border-top: 2px solid var(--color-fg);
		border-bottom: 0;
	}
	.assurance :global(.pairs dd) {
		margin-bottom: var(--spacing-1);
		font-size: var(--text-sm);
	}

	.assurance :global(.bowtie) {
		position: relative;
		display: grid;
		grid-template-columns: 1fr 1fr minmax(8rem, 0.8fr) 1fr 1fr;
		align-items: center;
		gap: var(--spacing-2);
		margin: 0;
		padding: var(--spacing-4) 0;
		list-style: none;
	}
	.assurance :global(.bowtie)::before {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--surface-1);
		clip-path: polygon(0 0, 44% 38%, 56% 38%, 100% 0, 100% 100%, 56% 62%, 44% 62%, 0 100%);
	}
	.assurance :global(.bowtie > li) {
		position: relative;
		font-size: var(--text-sm);
	}
	.assurance :global(.bowtie ul) {
		display: grid;
		gap: var(--spacing-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.assurance :global(.bowtie ul li) {
		padding: var(--spacing-1) var(--spacing-2);
		border: 1px solid var(--edge, var(--color-border));
		border-radius: var(--radius-sm);
		background: var(--color-bg);
	}
	.assurance :global(.bowtie [data-side='threats']),
	.assurance :global(.bowtie [data-side='consequences']) {
		--edge: var(--color-warning);
	}
	.assurance :global(.bowtie [data-side='prevent'] ul li),
	.assurance :global(.bowtie [data-side='mitigate'] ul li) {
		--edge: var(--color-success);
		border-inline-width: 4px;
	}
	.assurance :global(.bowtie [data-side='event'] ul li) {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		padding: var(--spacing-2);
		border: 2px solid var(--color-error);
		border-radius: 50%;
		font-weight: 600;
		text-align: center;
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
		.assurance :global(.fit),
		.assurance :global(.strategy),
		.assurance :global(.gsn-top) {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 720px) {
		.assurance :global(.vmodel li) {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--spacing-1);
			padding-inline: 0 calc(var(--depth) * 3%);
		}
		.assurance :global(.v-link) {
			justify-self: start;
			border-bottom: 0;
			padding: 0 0 0 var(--spacing-3);
		}
		.assurance :global(.v-arms) {
			display: none;
		}
		.assurance :global(.pm-chain li + li)::before {
			content: '↓';
			top: calc(-1 * var(--spacing-4));
			left: 0;
			width: 100%;
		}
		.assurance :global(.pm-link) {
			margin-inline: 0;
		}
		.assurance :global(.bowtie) {
			grid-template-columns: minmax(0, 1fr);
		}
		.assurance :global(.bowtie)::before {
			display: none;
		}
		.assurance :global(.bowtie > li + li)::before {
			content: '↓';
			display: block;
			color: var(--color-muted);
		}
		.assurance :global(.bowtie [data-side='event'] ul li) {
			aspect-ratio: auto;
			border-radius: var(--radius-sm);
		}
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
