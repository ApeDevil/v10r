<script lang="ts">
/**
 * "Cost at scale": the decision catalogue's economic side, computed in the build (`../cost-at-scale.ts`)
 * and shown as text: this component formats nothing and runs no engine, so it costs the page markup,
 * not script. Drawn in the build by `+page.server.ts` and placed as HTML, so its styles are the
 * page's, under `.cost`. The interactive version of the same comparisons is the lab on `/cost-efficiency`.
 */
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/index.ts';
import type { CostAtScale } from '../cost-at-scale.ts';
import PatternLinks from './PatternLinks.svelte';

let { cost }: { cost: CostAtScale } = $props();
const { copy } = $derived(cost);
</script>

<h2 id="cost-title">{copy.title}</h2>
<p class="section-lead">{copy.lead}</p>
<p class="note">{copy.illustrative}</p>

<h3>{copy.deliveryTitle}</h3>
<p class="section-lead">{copy.deliveryLead}</p>
<div class="scroll">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{copy.design}</HeaderCell>
				<HeaderCell>{copy.growth}</HeaderCell>
				{#each cost.demand as level}<HeaderCell class="num">{level}</HeaderCell>{/each}
			</Row>
		</Header>
		<Body>
			{#each cost.deliveries as row (row.delivery)}
				<Row>
					<Cell>{row.label}</Cell>
					<Cell><span lang="en">{row.growth}</span></Cell>
					{#each row.months as month}
						<Cell class="num"><strong>{month.total}</strong><span class="detail">{month.detail}</span></Cell>
					{/each}
				</Row>
			{/each}
		</Body>
	</Table>
</div>
<p class="note">{copy.moneyIntro} {copy.omitted}</p>

<h3>{copy.amplificationTitle}</h3>
<p class="section-lead">{copy.amplificationLead}</p>
<div class="scroll">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{copy.example}</HeaderCell>
				<HeaderCell>{copy.design}</HeaderCell>
				<HeaderCell>{copy.growth}</HeaderCell>
				<HeaderCell class="num">{copy.invocations} · {copy.calls} ({copy.perAsk})</HeaderCell>
				<HeaderCell class="num">{copy.total}</HeaderCell>
			</Row>
		</Header>
		<Body>
			{#each cost.examples as example (example.id)}
				{#each example.designs as design, index}
					<Row>
						{#if index === 0}<Cell rowspan={2}>{example.title}<span class="detail">{example.month}</span></Cell>{/if}
						<Cell>{design.label}</Cell>
						<Cell><span lang="en">{design.growth}</span></Cell>
						<Cell class="num">{design.invocations} · {design.calls}</Cell>
						<Cell class="num">{design.total}</Cell>
					</Row>
				{/each}
			{/each}
		</Body>
	</Table>
</div>
<ul class="backing">
	{#each cost.examples as example (example.id)}
		<li>
			<strong>{example.title}:</strong>
			{#if example.heldBy}{copy.heldBy} <code>{example.heldBy}</code>{:else}{copy.noGate}{/if}
			<PatternLinks ids={example.records} locale={cost.locale} />
		</li>
	{/each}
</ul>
<p class="note">{copy.notForecast}</p>

<h3>{copy.decisionsTitle}</h3>
<p class="section-lead">{copy.decisionsLead}</p>
{#each cost.decisions as decision (decision.id)}
	<details class="decision" id={`cost-${decision.id}`} data-read-aloud-skip>
		<summary>{decision.title}</summary>
		<ul>
			{#each decision.alternatives as alternative (alternative.id)}
				<li>
					<span lang="en">{alternative.approach}</span>:
					{#if alternative.compared.length > 0}<strong>{alternative.compared.join(' · ')}</strong>{:else}<span class="detail-inline">{copy.notCompared}</span>{/if}
				</li>
			{/each}
		</ul>
	</details>
{/each}

<details data-read-aloud-skip>
	<summary>{copy.assumptions}</summary>
	<ul class="plain" lang="en">
		{#each cost.prices.assumptions as assumption}<li>{assumption}</li>{/each}
		{#each cost.prices.sources as source}<li><a href={source} rel="noopener noreferrer" target="_blank">{source}</a></li>{/each}
	</ul>
</details>
<p><a class="lab-link" href={cost.lab}>{copy.labLink}</a></p>
