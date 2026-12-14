<script lang="ts">
/**
 * Scalability: the public face of Scale-Appropriate Architecture, beside Cost Efficiency and the
 * Studio. Four parts, top to bottom: the doctrine (credo and decision rules, read from its canonical
 * page), the architecture spectrum (drawn in the build, `_components/Spectrum.svelte`), the
 * bottleneck laboratory, and six perspectives on the laboratory's setting (`_perspectives/`), which
 * all read the one shared model in `#lib/scalability/`.
 *
 * The page is a file. Its first picture is computed in the build by the same call the browser makes
 * (`readSetting`), so without script every perspective still shows it. The model's code loads only
 * when a reader first changes the setting; after that each change is one bounded local call: no
 * request, no function, no server traffic. A perspective is a fragment (`/scalability#capacity`),
 * never a query; without script the fragment alone chooses what shows (`:target`).
 *
 * Motion explains a cause: a meter grows when demand grows. It runs only for readers who have not
 * asked for reduced motion; nothing moves on its own.
 */

import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Button, Input } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { LaboratoryReading, LaboratorySetting } from '#lib/scalability/bottleneck-laboratory.ts';
import Comparison from './_components/Comparison.svelte';
import Capacity from './_perspectives/Capacity.svelte';
import Demand from './_perspectives/Demand.svelte';
import Economics from './_perspectives/Economics.svelte';
import Evolution from './_perspectives/Evolution.svelte';
import Flow from './_perspectives/Flow.svelte';
import Resilience from './_perspectives/Resilience.svelte';
import { factor, figure, share } from './figures.ts';

let { data } = $props();
const copy = $derived(data.copy);
const locale = $derived(data.locale ?? 'en');
const currency = $derived(data.prices.currency);
const first = $derived(data.perspectives[0].id);

type Field = 'peakToAverage' | 'edgeCachePercent' | 'requestsFactor' | 'backgroundFactor' | 'hosts' | 'cores';
const FIELDS: Field[] = ['peakToAverage', 'edgeCachePercent', 'requestsFactor', 'backgroundFactor', 'hosts', 'cores'];

const typedOf = (setting: LaboratorySetting) =>
	Object.fromEntries(FIELDS.map((field) => [field, String(setting[field])])) as Record<Field, string>;

// svelte-ignore state_referenced_locally
let architecture = $state(data.setting.architecture);
// svelte-ignore state_referenced_locally
let example = $state(data.setting.example);
// svelte-ignore state_referenced_locally
let growth = $state(data.setting.growth);
// svelte-ignore state_referenced_locally
let typed = $state(typedOf(data.setting));
// svelte-ignore state_referenced_locally
let reading: LaboratoryReading = $state.raw(data.reading);
let computing = $state(false);

/** A field left empty or unreadable is NaN, which the model refuses by name; it is never read as zero. */
const read = (field: Field) => {
	// A number input's binding hands back a number, or null when it is empty.
	const raw = String(typed[field] ?? '').trim();
	return raw === '' ? Number.NaN : Number(raw);
};

const setting = $derived<LaboratorySetting>({
	architecture,
	example,
	growth,
	peakToAverage: read('peakToAverage'),
	edgeCachePercent: read('edgeCachePercent'),
	requestsFactor: read('requestsFactor'),
	backgroundFactor: read('backgroundFactor'),
	hosts: read('hosts'),
	cores: read('cores'),
});
const facts = $derived(data.facts.find((entry) => entry.id === architecture) ?? data.facts[0]);
const evaluation = $derived(reading.evaluation);

/** The model, loaded on the first change and kept. */
let laboratory: Promise<typeof import('#lib/scalability/bottleneck-laboratory.ts')> | null = null;
let asked = 0;
let touched = false;
// svelte-ignore state_referenced_locally
const firstPicture = JSON.stringify(data.setting);

$effect(() => {
	const wanted = $state.snapshot(setting) as LaboratorySetting;
	if (!touched && JSON.stringify(wanted) === firstPicture) return;
	touched = true;
	const ticket = ++asked;
	computing = true;
	laboratory ??= import('#lib/scalability/bottleneck-laboratory.ts');
	laboratory.then((module) => {
		if (ticket !== asked) return;
		reading = module.readSetting(wanted, data.prices);
		computing = false;
	});
});

/** A profile's hosts start as modelled; a reader's change to them is a lever on that profile only. */
function chooseArchitecture(id: (typeof data.architectureIds)[number]) {
	architecture = id;
	const modelled = data.facts.find((entry) => entry.id === id)?.hostsPerRegion ?? 0;
	typed.hosts = String(modelled);
	typed.cores = String(data.setting.cores);
}

function chooseExample(id: string) {
	example = id;
	const peak = data.examplePeaks[id];
	if (peak !== undefined) typed.peakToAverage = String(peak);
}

function reset() {
	architecture = data.setting.architecture;
	example = data.setting.example;
	growth = data.setting.growth;
	typed = typedOf(data.setting);
}

const summary = $derived.by(() => {
	if (!evaluation) return null;
	const offered = evaluation.resilience.outcomes.reduce((sum, outcome) => sum + outcome.offered, 0);
	const served = evaluation.resilience.outcomes.reduce((sum, outcome) => sum + outcome.served.value, 0);
	const found = evaluation.capacity.bottleneck;
	return {
		bottleneck: found,
		label: found ? evaluation.capacity.resources.find((entry) => entry.id === found.resource)?.label : null,
		served: offered > 0 ? served / offered : 1,
	};
});

let spectrum: HTMLElement | undefined = $state();
$effect(() => {
	for (const card of spectrum?.querySelectorAll<HTMLElement>('[data-arch]') ?? []) {
		card.toggleAttribute('data-selected', card.dataset.arch === architecture);
	}
});

/** The perspective the address names: its own fragment, or one of the sections it holds. */
let current = $state('');
let scripted = $state(false);
function follow() {
	const id = decodeURIComponent(location.hash.slice(1));
	const target = id ? document.getElementById(id) : null;
	current = target?.closest('[data-perspective]')?.id ?? first;
}
$effect(() => {
	follow();
	scripted = true;
});

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
</script>

<svelte:window onhashchange={follow} />

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
		compact
	/>

	<div class="scale">
		{@html data.doctrineHtml}

		<section id="spectrum" aria-labelledby="spectrum-heading">
			<h2 id="spectrum-heading">{copy.spectrumHeading}</h2>
			<p>{copy.spectrumLead}</p>
			<div class="spectrum" bind:this={spectrum}>
				{@html data.spectrum}
			</div>
		</section>

		<section id="laboratory" class="laboratory" aria-labelledby="laboratory-heading">
			<h2 id="laboratory-heading">{copy.labHeading}</h2>
			<p>{copy.labLead}</p>
			<noscript><p class="muted">{copy.labStatic}</p></noscript>

			<div class="controls" data-scripted={scripted ? 'true' : undefined}>
				<fieldset>
					<legend>{copy.labArchitecture}</legend>
					<div class="choices">
						{#each data.architectureIds as id (id)}
							<Button
								variant="outline"
								size="sm"
								aria-pressed={architecture === id}
								onclick={() => chooseArchitecture(id)}
							>
								{copy.architectures[id]}
							</Button>
						{/each}
					</div>
				</fieldset>
				<fieldset>
					<legend>{copy.labDemand}</legend>
					<div class="choices">
						{#each data.examples as id (id)}
							<Button variant="outline" size="sm" aria-pressed={example === id} onclick={() => chooseExample(id)}>
								{copy.examples[id as keyof typeof copy.examples]}
							</Button>
						{/each}
					</div>
					<p class="muted">{copy.illustrativeNote}</p>
				</fieldset>
				<fieldset>
					<legend>{copy.labGrowth}</legend>
					<div class="choices">
						{#each data.growthSteps as step (step)}
							<Button variant="outline" size="sm" aria-pressed={growth === step} onclick={() => (growth = step)}>
								{factor(step, locale)}
							</Button>
						{/each}
					</div>
				</fieldset>
				<div class="levers">
					<label>
						<span>{copy.labPeak}</span>
						<Input type="number" inputmode="decimal" min={data.bounds.peakToAverage.min} max={data.bounds.peakToAverage.max} step="any" bind:value={typed.peakToAverage} />
					</label>
					<label>
						<span>{copy.labCache}</span>
						<Input type="number" inputmode="decimal" min="0" max="100" step="any" bind:value={typed.edgeCachePercent} />
					</label>
					<label>
						<span>{copy.labRequests}</span>
						<Input type="number" inputmode="decimal" min={data.bounds.requestsPerSessionFactor.min} max={data.bounds.requestsPerSessionFactor.max} step="any" bind:value={typed.requestsFactor} />
					</label>
					<label>
						<span>{copy.labBackground}</span>
						<Input type="number" inputmode="decimal" min={data.bounds.backgroundQueriesFactor.min} max={data.bounds.backgroundQueriesFactor.max} step="any" bind:value={typed.backgroundFactor} />
					</label>
					<label>
						<span>{copy.labHosts}</span>
						<Input type="number" inputmode="numeric" min={data.bounds.hostsPerRegion.min} max={data.bounds.hostsPerRegion.max} step="1" disabled={!facts.hasHosts} bind:value={typed.hosts} />
					</label>
					<label>
						<span>{copy.labCores}</span>
						<Input type="number" inputmode="numeric" min={data.bounds.coresPerHost.min} max={data.bounds.coresPerHost.max} step="1" disabled={!facts.hasHosts} bind:value={typed.cores} />
					</label>
				</div>
				{#if !facts.hasHosts}<p class="muted">{copy.labHostsOff}</p>{/if}
				<Button variant="ghost" size="sm" onclick={reset}>{copy.labReset}</Button>
			</div>

			<div class="verdict" aria-live="polite" aria-busy={computing}>
				{#if reading.problems.length > 0}
					<p><strong>{copy.labProblems}</strong></p>
					<ul lang="en">
						{#each reading.problems as problem (problem.field)}<li>{problem.message}</li>{/each}
					</ul>
				{:else if summary}
					<p>
						<strong>{copy.architectures[reading.setting.architecture]}</strong> ·
						{#if summary.bottleneck}
							{summary.bottleneck.binding ? copy.labSummaryBinding : copy.labSummaryFirst}
							<strong lang="en">{summary.label}</strong>
							({copy.headroom} {factor(summary.bottleneck.headroomFactor.value, locale)})
						{:else}
							{copy.labSummaryNone}
						{/if}
						· {share(summary.served, locale)} {copy.labServed}
						<span class="tag" data-kind="modelled">{copy.kinds.modelled}</span>
					</p>
				{/if}
			</div>

			<Comparison {reading} {copy} {locale} {currency} />
		</section>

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
					{#if !evaluation}
						<p class="muted">{copy.labProblems}</p>
					{:else if perspective.id === 'demand'}
						<Demand {evaluation} {copy} {locale} />
					{:else if perspective.id === 'flow'}
						<Flow {evaluation} {facts} {copy} {locale} />
					{:else if perspective.id === 'capacity'}
						<Capacity {evaluation} {copy} {locale} />
					{:else if perspective.id === 'economics'}
						<Economics {evaluation} {copy} {locale} {currency} pricesChecked={data.pricesChecked} />
					{:else if perspective.id === 'resilience'}
						<Resilience {evaluation} {copy} {locale} />
					{:else}
						<Evolution {evaluation} {copy} {locale} />
					{/if}
				</section>
			{/each}
		</div>

		{@html data.evidenceHtml}
	</div>

	<BackLink href="/" label={m.nav_home()} />
</PageContainer>

<style>
	/* The spectrum is drawn in the build and placed as HTML, and the perspectives are child
	   components, so their styles reach them as :global under .scale. The vocabulary follows /ced
	   and /code-garden: a plate is a drawing in a ruled frame, a tag says what kind of claim stands
	   beside it. */
	.scale :global(.credo) {
		max-width: 72ch;
		margin: var(--spacing-4) 0;
		padding: var(--spacing-3) var(--spacing-4);
		border-left: 3px solid var(--color-primary);
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--color-heading);
	}
	.scale :global(.cell-label) {
		display: block;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}
	.scale :global(.rules) {
		max-width: 78ch;
		margin-bottom: var(--spacing-4);
	}
	.scale :global(.rules summary) {
		cursor: pointer;
		font-weight: 600;
		color: var(--color-heading);
	}
	.scale :global(.rules ol) {
		display: grid;
		gap: var(--spacing-2);
		margin: var(--spacing-3) 0;
		font-size: var(--text-sm);
	}

	.scale :global(section) {
		scroll-margin-top: 4rem;
	}
	.scale :global(h2) {
		margin: var(--spacing-5) 0 var(--spacing-2);
		font-size: var(--text-lg);
	}
	.scale :global(h3) {
		margin: var(--spacing-4) 0 var(--spacing-2);
		font-size: var(--text-base);
	}
	.scale :global(p) {
		margin: 0 0 var(--spacing-3);
		max-width: 78ch;
	}
	.scale :global(a) {
		color: var(--color-primary);
	}
	.scale :global(.muted) {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.scale :global(.scroll) {
		overflow-x: auto;
		max-width: 100%;
	}
	.scale :global(.plate) {
		margin: var(--spacing-3) 0 var(--spacing-4);
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
	}
	.scale :global(.headline) {
		font-size: var(--text-base);
	}
	.scale :global(.headline strong) {
		font-variant-numeric: tabular-nums;
	}
	.scale :global(.headline[data-binding]) {
		color: var(--color-error);
	}

	.scale :global(.tag) {
		display: inline-block;
		margin-inline-start: var(--spacing-1);
		padding: 0 var(--spacing-2);
		border: 1px solid var(--tag, var(--color-border));
		border-radius: var(--radius-sm);
		color: var(--tag, var(--color-muted));
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.04em;
		white-space: nowrap;
		vertical-align: baseline;
	}
	.scale :global([data-kind='observed']),
	.scale :global([data-kind='measured']),
	.scale :global([data-kind='served']),
	.scale :global([data-kind='simplifies']) {
		--tag: var(--color-success);
	}
	.scale :global([data-kind='documented']),
	.scale :global([data-kind='theoretical']),
	.scale :global([data-kind='expands']) {
		--tag: var(--color-primary);
	}
	.scale :global([data-kind='modelled']),
	.scale :global([data-kind='illustrative']),
	.scale :global([data-kind='floor']),
	.scale :global([data-kind='degraded']) {
		--tag: var(--color-warning);
	}
	.scale :global([data-kind='refused']),
	.scale :global([data-kind='unsupported']),
	.scale :global([data-severity='suspended']),
	.scale :global([data-severity='refused']),
	.scale :global([data-severity='cut-off']),
	.scale :global([data-severity='saturated']) {
		--tag: var(--color-error);
	}
	.scale :global([data-severity='degraded']),
	.scale :global([data-severity='billed']) {
		--tag: var(--color-warning);
	}

	/* The spectrum: a horizontal track of cards, current Velociraptor marked, the evaluated one ringed. */
	.spectrum :global(.sprite) {
		position: absolute;
		width: 0;
		height: 0;
		overflow: hidden;
	}
	.spectrum :global(.spectrum-track) {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(15rem, 1fr);
		gap: var(--spacing-3);
		margin: 0;
		padding: var(--spacing-2) var(--spacing-1) var(--spacing-3);
		list-style: none;
		overflow-x: auto;
		scroll-snap-type: x proximity;
	}
	.spectrum :global(.spectrum-card) {
		position: relative;
		scroll-snap-align: center;
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-top: 3px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		font-size: var(--text-sm);
	}
	.spectrum :global(.spectrum-card[data-current]) {
		border-top-color: var(--color-success);
		background: var(--surface-1);
	}
	.spectrum :global(.spectrum-card[data-selected]) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
	.spectrum :global(.spectrum-card h3) {
		margin: 0 0 var(--spacing-1);
		padding-right: var(--spacing-5);
	}
	.spectrum :global(.spectrum-card .tag) {
		margin-inline-start: 0;
		white-space: normal;
	}
	.spectrum :global(.spectrum-step) {
		position: absolute;
		top: var(--spacing-2);
		right: var(--spacing-3);
		font-family: var(--font-mono, ui-monospace, monospace);
		color: var(--color-muted);
	}
	.spectrum :global(.spectrum-into) {
		margin: var(--spacing-2) 0;
		font-size: var(--text-xs);
	}
	.spectrum :global(.spectrum-strategies) {
		display: block;
		margin-top: var(--spacing-1);
		color: var(--color-primary);
		font-family: var(--font-mono, ui-monospace, monospace);
	}
	.spectrum :global(.spectrum-parts) {
		display: grid;
		gap: var(--spacing-1);
		margin: 0 0 var(--spacing-2);
		padding: 0;
		list-style: none;
	}
	.spectrum :global(.spectrum-parts li) {
		display: flex;
		gap: var(--spacing-2);
		align-items: center;
		padding: 2px var(--spacing-2);
		border-left: 3px solid transparent;
	}
	.spectrum :global(.spectrum-parts li[data-fresh]) {
		border-left-color: var(--color-primary);
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}
	.spectrum :global(.spectrum-parts li[data-hypothetical]) {
		border-style: dashed;
		color: var(--color-muted);
	}
	.spectrum :global(.spectrum-glyph) {
		flex: none;
		width: 1.1rem;
		height: 1.1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.spectrum :global(.spectrum-gone) {
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.spectrum :global(.spectrum-standing) {
		margin: 0;
		font-size: var(--text-xs);
	}
	@media (prefers-reduced-motion: no-preference) {
		@supports (animation-timeline: view()) {
			.spectrum :global(.spectrum-card) {
				animation: settle linear both;
				animation-timeline: view(inline);
				animation-range: cover 0% cover 50%;
			}
		}
	}
	@keyframes settle {
		from {
			opacity: 0.55;
			transform: scale(0.94);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	.scale :global(.legend) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		align-items: center;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.scale :global(.key) {
		display: inline-block;
		width: 0.9rem;
		height: 0.6rem;
		margin-inline-end: var(--spacing-1);
		border-radius: 2px;
		background: var(--key, var(--color-border));
	}
	.scale :global(.key.peak),
	.scale :global(.fill.peak) {
		--key: var(--color-primary);
		--fill: var(--color-primary);
	}
	.scale :global(.key.mean),
	.scale :global(.fill.mean) {
		--key: var(--color-success);
		--fill: var(--color-success);
	}
	.scale :global([data-part='served']) {
		--key: var(--color-success);
		--part: var(--color-success);
	}
	.scale :global([data-part='refused']) {
		--key: var(--color-error);
		--part: var(--color-error);
	}
	.scale :global([data-part='unsupported']) {
		--key: var(--color-muted);
		--part: var(--color-muted);
	}
	.scale :global([data-part='fresh']) {
		--key: var(--color-primary);
	}
	.scale :global([data-part='hypothetical']) {
		--key: transparent;
		outline: 1px dashed var(--color-muted);
	}
	.scale :global(.meters),
	.scale :global(.outcomes),
	.scale :global(.resources),
	.scale :global(.criteria),
	.scale :global(.figures),
	.scale :global(.counts) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0 0 var(--spacing-3);
		padding: 0;
		list-style: none;
		font-size: var(--text-sm);
	}
	.scale :global(.meters li),
	.scale :global(.outcomes li) {
		display: grid;
		grid-template-columns: minmax(8rem, 12rem) minmax(6rem, 1fr) minmax(9rem, auto);
		gap: var(--spacing-3);
		align-items: center;
	}
	.scale :global([data-part='normal']) {
		--key: var(--color-success);
		--part: var(--color-success);
	}
	.scale :global([data-part='constrained']) {
		--key: var(--color-warning);
		--part: var(--color-warning);
	}
	.scale :global([data-part='critical']) {
		--key: var(--color-error);
		--part: var(--color-error);
	}
	.scale :global([data-part='unknown']) {
		--key: var(--color-muted);
	}
	.scale :global(.stack.gauge) {
		height: 1rem;
		margin: var(--spacing-2) 0;
	}
	.scale :global(.gauge-legend) {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.scale :global([data-kind='live']),
	.scale :global([data-kind='tested']),
	.scale :global([data-kind='deployed']) {
		--tag: var(--color-success);
	}
	.scale :global([data-kind='prepared']),
	.scale :global([data-kind='optional']),
	.scale :global([data-kind='proposed']) {
		--tag: var(--color-warning);
	}
	.scale :global([data-kind='essential']),
	.scale :global([data-kind='required']),
	.scale :global([data-kind='implemented']) {
		--tag: var(--color-primary);
	}
	.scale :global(.modes td) {
		white-space: nowrap;
	}
	.scale :global(.meters li[data-off]) {
		opacity: 0.6;
	}
	.scale :global(.meter),
	.scale :global(.stack),
	.scale :global(.strip) {
		position: relative;
		display: block;
		height: 0.75rem;
		border-radius: 2px;
		background: color-mix(in srgb, var(--color-fg) 8%, transparent);
		overflow: hidden;
	}
	.scale :global(.meter.wide) {
		height: 0.9rem;
		margin: var(--spacing-1) 0;
	}
	.scale :global(.fill) {
		position: absolute;
		inset: 0 auto 0 0;
		width: calc(var(--w, 0) * 100%);
		background: var(--fill, var(--color-primary));
	}
	.scale :global(.fill.mean) {
		height: 40%;
		top: 30%;
	}
	.scale :global(.fill[data-over]) {
		--fill: var(--color-error);
	}
	.scale :global(.span) {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(var(--from, 0) * 100%);
		width: calc((var(--to, 0) - var(--from, 0)) * 100%);
		background: color-mix(in srgb, var(--color-primary) 22%, transparent);
	}
	.scale :global(.limit-mark) {
		position: absolute;
		top: -2px;
		bottom: -2px;
		left: 50%;
		width: 2px;
		background: var(--color-fg);
	}
	.scale :global(.stack) {
		display: flex;
	}
	.scale :global(.part) {
		flex: none;
		width: calc(var(--w, 0) * 100%);
		background: var(--part);
	}
	.scale :global(.marker) {
		position: absolute;
		top: -2px;
		bottom: -2px;
		left: calc(var(--at, 0) * 100% - 2px);
		width: 4px;
		background: var(--color-fg);
	}
	@media (prefers-reduced-motion: no-preference) {
		.scale :global(.fill),
		.scale :global(.part),
		.scale :global(.span),
		.scale :global(.marker) {
			transition:
				width 400ms ease,
				left 400ms ease;
		}
	}
	.scale :global(.meter-figure) {
		font-variant-numeric: tabular-nums;
	}
	.scale :global(.resources li),
	.scale :global(.criteria li) {
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
	}
	.scale :global(.resources li[data-bottleneck]) {
		border-color: var(--color-error);
		box-shadow: inset 3px 0 0 var(--color-error);
	}
	.scale :global(.criteria li[data-position='within']),
	.scale :global(.criteria li[data-position='above']) {
		box-shadow: inset 3px 0 0 var(--color-warning);
	}
	.scale :global(.resource-head) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-2);
		align-items: baseline;
	}
	.scale :global(.resource-head .tag) {
		margin-inline-start: 0;
	}
	.scale :global(.resource-name) {
		font-weight: 600;
		color: var(--color-heading);
	}
	.scale :global(.resource-figures) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-4);
		margin: 0;
		max-width: none;
	}
	.scale :global(.counts) {
		grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
	}
	.scale :global(.counts strong) {
		font-size: var(--text-lg);
		font-variant-numeric: tabular-nums;
	}
	.scale :global(.pair) {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-4);
	}
	.scale :global(.flows) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		font-size: var(--text-sm);
	}
	.scale :global(.flows dt) {
		font-weight: 600;
	}
	.scale :global(.flows dd) {
		margin: 0;
	}

	.scale :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
	}
	.scale :global(caption) {
		text-align: left;
		font-weight: 600;
		padding-bottom: var(--spacing-1);
	}
	.scale :global(th),
	.scale :global(td) {
		padding: var(--spacing-2);
		border-bottom: 1px solid var(--color-border);
		text-align: left;
		vertical-align: top;
		font-variant-numeric: tabular-nums;
	}
	.scale :global(thead th) {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
		border-bottom-color: var(--color-fg);
	}
	.scale :global(tbody th) {
		font-weight: 600;
	}
	.scale :global(.flow td) {
		background: color-mix(in srgb, var(--color-primary) calc(var(--shade, 0) * 30%), transparent);
	}
	.scale :global(.flow-month) {
		display: block;
		font-weight: 600;
	}
	.scale :global(.flow-unit) {
		display: block;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.scale :global(.compare td[data-best]) {
		font-weight: 700;
		color: var(--color-success);
	}
	.scale :global(.compare td[data-short]) {
		color: var(--color-error);
	}
	.scale :global(.compare tr[data-selected]) {
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}
	.scale :global(.glyph) {
		display: inline-block;
		width: 0.7rem;
		height: 0.7rem;
		margin-inline-end: var(--spacing-1);
		border: 1.5px solid var(--color-primary);
		border-radius: 2px;
	}
	.scale :global(.glyph[data-strategy='remove-work']) {
		transform: scale(0.6);
	}
	.scale :global(.glyph[data-strategy='cache']) {
		box-shadow: 0 -3px 0 var(--color-primary);
	}
	.scale :global(.glyph[data-strategy='vertical-scaling']) {
		height: 1rem;
	}
	.scale :global(.glyph[data-strategy='horizontal-scaling']) {
		box-shadow: 4px 0 0 -1.5px var(--color-bg), 4px 0 0 0 var(--color-primary);
	}

	.laboratory {
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		outline: 1px solid var(--color-border);
		outline-offset: 3px;
		background: var(--surface-1);
	}
	.controls {
		display: grid;
		gap: var(--spacing-3);
		margin-bottom: var(--spacing-3);
	}
	.controls:not([data-scripted]) {
		display: none;
	}
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}
	legend {
		margin-bottom: var(--spacing-1);
		font-weight: 600;
		font-size: var(--text-sm);
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
	.choices :global([aria-pressed='true']),
	.choices :global([aria-pressed='true']:hover) {
		background: var(--color-fg);
		color: var(--color-bg);
	}
	.levers {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: var(--spacing-3);
	}
	.levers label {
		display: grid;
		gap: var(--spacing-1);
		font-size: var(--text-sm);
	}
	.verdict {
		margin: var(--spacing-3) 0;
		padding: var(--spacing-3);
		border-left: 3px solid var(--color-primary);
		background: var(--color-bg);
	}
	.verdict p {
		margin: 0;
	}

	/* The perspective tabs: a ruled strip with the current one inverted, as on /ced. */
	.perspectives {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		margin-top: var(--spacing-5);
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

	/* Without script the fragment chooses the view; with it, `data-on` does. */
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
	}

	.scale :global(.further) {
		margin-top: var(--spacing-5);
		border-top: 1px solid var(--color-border);
	}
	.scale :global(.further ul) {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (max-width: 720px) {
		.scale :global(.meters li),
		.scale :global(.outcomes li) {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--spacing-1);
		}
		.scale :global(.pair) {
			grid-template-columns: minmax(0, 1fr);
		}
		.spectrum :global(.spectrum-track) {
			grid-auto-columns: minmax(78%, 1fr);
		}
		.laboratory {
			padding: var(--spacing-3);
		}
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
