<script lang="ts">
import '#lib/components/composites/read-aloud/read-aloud.css';
import { NavGrid } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { findStudioArea, studioModeHref } from '#lib/studio/catalog.ts';
import { studioModeDescriptions } from '#lib/studio/descriptions.ts';
import {
	DECISION_CATALOG,
	ENGINEERING_DOMAIN_QUESTIONS,
	ENGINEERING_DOMAIN_TITLES,
	ENGINEERING_DOMAINS,
} from '#patterns/architecture-engineering/index.ts';
import DecisionDetails from './_components/DecisionDetails.svelte';

let { data } = $props();

const area = findStudioArea('architecture');

const decisionsByDomain = ENGINEERING_DOMAINS.map((domain) => ({
	domain,
	decisions: DECISION_CATALOG.decisions.filter((decision) => decision.domain === domain),
}));

let reading = $state<HTMLElement>();
$effect(() => (reading ? attachReadAloud(reading) : undefined));
</script>

<div class="overview" bind:this={reading}>
	<section class="intro">
		<p class="lead">{m.studio_architecture_lead()}</p>
		<ul class="roles">
			<li><strong>{m.studio_role_engineering_title()}</strong> {m.studio_role_engineering()}</li>
			<li><strong>{m.studio_role_patterns_title()}</strong> {m.studio_role_patterns()}</li>
			<li><strong>{m.studio_role_studio_title()}</strong> {m.studio_role_studio()}</li>
		</ul>
	</section>

	{#if area}
		<section aria-labelledby="modes-title">
			<h2 id="modes-title">{m.studio_overview_modes_title()}</h2>
			<NavGrid>
				{#each area.modes as mode}
					<LinkCard href={studioModeHref(area, mode)} icon={mode.icon} title={mode.label()} description={studioModeDescriptions[mode.slug]()} />
				{/each}
			</NavGrid>
		</section>
	{/if}

	<section class="drawn" aria-labelledby="principles-title">
		{@html data.principles}
	</section>

	<section aria-labelledby="decisions-title">
		<h2 id="decisions-title">{m.studio_overview_decisions_title()}</h2>
		<p class="section-lead">{m.studio_overview_decisions_lead()}</p>
		{#each decisionsByDomain as group}
			<div class="domain" id={`domain-${group.domain}`}>
				<h3>{ENGINEERING_DOMAIN_TITLES[group.domain]}</h3>
				<p class="domain-question">{ENGINEERING_DOMAIN_QUESTIONS[group.domain]}</p>
				{#each group.decisions as decision}
					<details class="decision" id={`decision-${decision.id}`}>
						<summary>
							<span class="decision-title">{decision.title}</span>
							<span class="decision-question">{decision.question}</span>
						</summary>
						<DecisionDetails {decision} />
					</details>
				{/each}
			</div>
		{/each}
	</section>

	<section id="cost-at-scale" class="drawn cost" aria-labelledby="cost-title">
		{@html data.costAtScale}
	</section>

	<section id="fit-at-scale" class="drawn fit" aria-labelledby="fit-title">
		{@html data.fitAtScale}
	</section>

	<section class="drawn evidence" aria-labelledby="labs-title">
		{@html data.labs}
	</section>

	{@html data.narrationTemplate}
</div>

<style>
	/* The principles, cost, fit and evidence sections are drawn in the build (`+page.server.ts`) and
	   placed as HTML, so their styles reach them as :global under .drawn. */
	.overview {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
	}

	section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		scroll-margin-top: 5rem;
	}

	h2,
	.drawn :global(h2) {
		font-size: var(--text-h2);
		font-weight: 600;
		margin: 0;
	}

	h3,
	.drawn :global(h3) {
		font-size: var(--text-h3);
		font-weight: 600;
		margin: 0;
	}

	.cost :global(h3) {
		margin-top: var(--spacing-3);
	}

	.lead {
		font-size: var(--text-fluid-base);
		max-width: 70ch;
		margin: 0;
	}

	.roles,
	.drawn :global(.principles) {
		margin: 0;
		padding-left: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		max-width: 80ch;
	}

	.section-lead,
	.domain-question,
	.drawn :global(.section-lead) {
		color: var(--color-muted);
		max-width: 70ch;
		margin: 0;
	}

	.domain {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		margin-top: var(--spacing-3);
	}

	.decision,
	.cost :global(.decision),
	.fit :global(.mix) {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--spacing-3);
		background: var(--surface-1);
	}

	.decision summary,
	.cost :global(.decision summary),
	.fit :global(.mix summary) {
		cursor: pointer;
	}

	.decision summary {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.decision[open] summary {
		margin-bottom: var(--spacing-3);
	}

	.decision-title,
	.cost :global(.decision summary) {
		font-weight: 600;
	}

	.cost :global(.decision[open] summary) {
		margin-bottom: var(--spacing-2);
	}

	.decision-question {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.drawn :global(p),
	.drawn :global(ul) {
		margin: 0;
	}

	.drawn :global(.note),
	.drawn :global(.detail),
	.drawn :global(.detail-inline) {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		max-width: 70ch;
	}

	.drawn :global(.detail) {
		display: block;
	}

	.drawn :global(.scroll) {
		overflow-x: auto;
	}

	.drawn :global(.scroll table) {
		min-width: 44rem;
		line-height: 1.4;
	}

	.fit :global(.scroll) {
		margin-top: var(--spacing-2);
	}

	.drawn :global(.num) {
		text-align: end;
	}

	.cost :global(.backing),
	.cost :global(.decision ul),
	.cost :global(.plain),
	.fit :global(.moves),
	.fit :global(.moves ul) {
		padding-left: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.cost :global(.backing) {
		font-size: var(--text-fluid-sm);
	}

	.fit :global(.moves-title) {
		font-weight: 600;
		margin-top: var(--spacing-3);
	}

	.drawn :global(a) {
		color: var(--color-primary);
	}

	.cost :global(a) {
		overflow-wrap: anywhere;
	}

	.evidence :global(.labs) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
		gap: var(--spacing-4);
	}

	.evidence :global(.lab) {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		background: var(--surface-1);
	}

	.evidence :global(.lab ul) {
		padding-left: var(--spacing-5);
	}

	.evidence :global(.lab-head) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		align-items: center;
		justify-content: space-between;
	}

	.evidence :global(.list-title) {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-muted);
	}

	.evidence :global(.limitations) {
		font-size: var(--text-fluid-sm);
	}
</style>
