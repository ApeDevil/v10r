<script lang="ts">
import { tick } from 'svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/table/index.ts';
import type LoadingStrategyCalculator from '#lib/components/showcases/supply/LoadingStrategyCalculator.svelte';
import { getLocale, localizeHref } from '#lib/i18n/index.ts';
import { loadAdoptionWords } from '#lib/showcases/supply/supply-adoption-catalogs.ts';
import type { SupplyAdoptionWords } from '#lib/showcases/supply/supply-adoption-words.ts';
import { browser } from '$app/env';
import { getShowcaseCard } from '../showcases';

let { data } = $props();

const card = getShowcaseCard('/showcases/supply');
const findings = $derived(data.findings);

const locale = getLocale();
let calculator = $state.raw<{ Form: typeof LoadingStrategyCalculator; words: SupplyAdoptionWords } | null>(null);
let failed = $state(false);
let calculatorHeading: HTMLHeadingElement;

async function openCalculator() {
	if (!browser) return;
	failed = false;
	try {
		const [{ default: Form }, words] = await Promise.all([
			import('#lib/components/showcases/supply/LoadingStrategyCalculator.svelte'),
			loadAdoptionWords(locale),
		]);
		calculator = { Form, words };
		await tick();
		calculatorHeading.focus();
	} catch {
		failed = true;
	}
}
</script>

<ShowcaseLayout {card}>
	<div class="page">
		<div class="intro">
			<p>{findings.lede}</p>
			<nav aria-labelledby="supply-pages">
				<strong id="supply-pages">{findings.pagesHeading}</strong>
				{#each findings.pages as { href, label } (href)}
					<a href={localizeHref(href)} data-sveltekit-reload>{label}</a>
				{/each}
			</nav>
		</div>

		<section aria-labelledby="supply-verdict">
			<h2 id="supply-verdict">{findings.verdictHeading}</h2>
			<p>{findings.verdict}</p>
			<Table>
				<Header>
					<Row>
						{#each findings.columns as column}
							<HeaderCell>{column}</HeaderCell>
						{/each}
					</Row>
				</Header>
				<Body>
					{#each findings.measures as measure (measure.label)}
						<Row>
							<Cell>{measure.label}</Cell>
							<Cell>{measure.eager}</Cell>
							<Cell>{measure.adaptive}</Cell>
							<Cell>{measure.basis}</Cell>
						</Row>
					{/each}
				</Body>
			</Table>
			<p class="note">{findings.tableCaption}</p>
		</section>

		<section aria-labelledby="supply-rules">
			<h2 id="supply-rules">{findings.rulesHeading}</h2>
			<p>{findings.rulesIntro}</p>
			<dl>
				{#each findings.rules as { name, rule } (name)}
					<dt>{name}</dt>
					<dd>{rule}</dd>
				{/each}
			</dl>
		</section>

		<section aria-labelledby="supply-calculator">
			<h2 id="supply-calculator" tabindex="-1" bind:this={calculatorHeading}>{findings.calculatorHeading}</h2>
			<p>{findings.calculatorIntro}</p>
			{#if calculator}
				<calculator.Form words={calculator.words} {locale} />
			{:else}
				{#if failed}<p role="alert">{findings.calculatorFailed}</p>{/if}
				<div><Button onclick={openCalculator}>{findings.calculatorOpen}</Button></div>
			{/if}
		</section>

		<section aria-labelledby="supply-eager">
			<h2 id="supply-eager">{findings.eagerHeading}</h2>
			<ul>
				{#each findings.eagerReasons as reason}<li>{reason}</li>{/each}
			</ul>
		</section>

		<section aria-labelledby="supply-limits">
			<h2 id="supply-limits">{findings.limitsHeading}</h2>
			<ul>
				{#each findings.limits as limit}<li>{limit}</li>{/each}
			</ul>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	.intro,
	section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-7);
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-5);
	}

	nav a {
		color: var(--color-primary);
	}

	p,
	dl,
	ul {
		margin: 0;
		max-width: 70ch;
	}

	h2 {
		margin: 0;
		font-size: var(--text-h2);
		font-weight: 600;
	}

	.note {
		color: var(--color-muted);
	}

	ul {
		padding-left: var(--spacing-5);
		list-style: disc;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: 0 0 var(--spacing-3);
	}
</style>
