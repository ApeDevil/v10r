<script lang="ts">
import { Card, EmptyState } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Tag } from '#lib/components/primitives/index.ts';
import type { PageData } from './$types';

let { data }: { data: PageData } = $props();

const words = $derived(data.copy.words);
const ranges = ['7', '30', '90'];
const stateVariant = { read: 'success', refused: 'warning', failed: 'error', skipped: 'secondary' } as const;

function count(n: number | null): string {
	return n === null ? '—' : new Intl.NumberFormat().format(n);
}

function percent(share: number | null): string {
	return share === null ? '—' : `${Math.round(share * 1000) / 10} %`;
}
</script>

<Stack gap="6">
	<Cluster justify="between" align="center">
		<div>
			<h2 class="text-fluid-lg font-semibold">{words.title}</h2>
			<p class="text-fluid-sm text-muted">{words.subtitle}</p>
			<p class="text-fluid-xs text-muted">{words.why}</p>
		</div>
		<div class="filter-bar">
			{#each ranges as r (r)}
				<a
					href="/admin/analytics/crawlers?range={r}"
					class="filter-link"
					class:active={data.range === r}
					aria-current={data.range === r ? 'page' : undefined}>{r}d</a
				>
			{/each}
		</div>
	</Cluster>

	{#if !data.configured}
		<Card>
			<p class="text-fluid-sm">
				<Tag variant="warning" label={words.notConfigured} />
				{words.notConfiguredDetail}
			</p>
		</Card>
	{/if}

	{#if data.latest}
		<Card>
			{#snippet header()}
				<h2 class="text-fluid-lg font-semibold">{words.healthTitle} · {data.latest?.day}</h2>
			{/snippet}
			<dl class="facts text-fluid-sm">
				<dt>{words.healthWindow}</dt>
				<dd class="mono">{data.latest.window}</dd>
				<dt>{words.healthCalls}</dt>
				<dd>{data.latest.calls}</dd>
				<dt>{words.healthHours}</dt>
				<dd>{data.latest.hours}</dd>
			</dl>
			<Cluster gap="2" wrap>
				{#each data.latest.sources as s (s.source)}
					<Tag variant={stateVariant[s.state]} label={`${s.source}: ${s.label}`} />
				{/each}
			</Cluster>
			{#if data.latest.failures.length > 0}
				<p class="text-fluid-xs text-muted">{words.healthFailures}:</p>
				<ul class="text-fluid-xs mono">
					{#each data.latest.failures as failure, i (i)}
						<li>{failure}</li>
					{/each}
				</ul>
			{/if}
		</Card>
	{:else}
		<EmptyState icon="i-lucide-radar" title={words.empty} description={words.emptyDetail} />
	{/if}

	{#if data.days.length > 0}
		<Card>
			{#snippet header()}
				<h2 class="text-fluid-lg font-semibold">{words.daysTitle}</h2>
			{/snippet}
			<p class="text-fluid-sm text-muted">{words.daysHelp}</p>
			<div class="table-wrap" tabindex="0" role="region" aria-label={words.daysTitle}>
				<table class="data-table">
					<thead>
						<tr>
							<th>{words.colDay}</th>
							<th>{words.colRequests}</th>
							<th>{words.colSampled}</th>
							<th>{words.colCrawlers}</th>
							<th>{words.colBrowserShaped}</th>
							<th>{words.colFunctions}</th>
							<th>{words.colWave}</th>
						</tr>
					</thead>
					<tbody>
						{#each data.days as line (line.day)}
							<tr>
								<td class="mono">{line.day}</td>
								<td>{count(line.requests)}</td>
								<td>{count(line.records)}{line.weighted ? '' : ` (${words.unweighted})`}</td>
								<td>{percent(line.crawlerShare)}</td>
								<td>{percent(line.browserShapedShare)}</td>
								<td>{percent(line.functionShare)}</td>
								<td class="text-muted">{line.waves.join(', ')}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</Card>

		{#each [{ title: words.sampledTitle, groups: data.sampled, valueLabel: words.colEstimate }, { title: words.countedTitle, groups: data.counted, valueLabel: words.colCount }] as section (section.title)}
			<h2 class="text-fluid-lg font-semibold">{section.title}</h2>
			<div class="grid">
				{#each section.groups.filter((g) => g.rows.length > 0) as group (group.key)}
					<Card>
						{#snippet header()}
							<h3 class="text-fluid-base font-semibold">{group.label}</h3>
						{/snippet}
						<div class="table-wrap" tabindex="0" role="region" aria-label={group.label}>
							<table class="data-table">
								<thead>
									<tr>
										<th>{words.colValue}</th>
										<th>{section.valueLabel}</th>
										<th>{words.colShare}</th>
									</tr>
								</thead>
								<tbody>
									{#each group.rows as row (row.value)}
										<tr>
											<td class="mono value">{row.value}</td>
											<td>{count(row.total)}</td>
											<td>{percent(row.share)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</Card>
				{/each}
			</div>
		{/each}
	{/if}

	{#await data.history then weeks}
		{#if weeks.length > 0}
			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{words.historyTitle}</h2>
				{/snippet}
				<p class="text-fluid-sm text-muted">{words.historyHelp}</p>
				<div class="table-wrap" tabindex="0" role="region" aria-label={words.historyTitle}>
					<table class="data-table">
						<thead>
							<tr>
								<th>{words.colWeek}</th>
								<th>{words.colCategory}</th>
								<th>{words.colCount}</th>
							</tr>
						</thead>
						<tbody>
							{#each weeks as week (week.week + week.category)}
								<tr>
									<td class="mono">{week.week}</td>
									<td>{week.category}</td>
									<td>{count(week.hits)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</Card>
		{/if}
	{/await}
</Stack>

<style>
.filter-bar {
	display: flex;
	gap: var(--spacing-1);
}
.filter-link {
	padding: var(--spacing-1) var(--spacing-2);
	border-radius: var(--radius-sm);
	font-size: var(--text-fluid-xs);
	font-family: ui-monospace, monospace;
	color: var(--color-muted);
	text-decoration: none;
}
.filter-link.active {
	background: var(--color-fg);
	color: var(--color-bg);
}
.facts {
	display: grid;
	grid-template-columns: max-content 1fr;
	gap: var(--spacing-1) var(--spacing-4);
	margin-bottom: var(--spacing-3);
}
.facts dt {
	color: var(--color-muted);
}
.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
	gap: var(--spacing-4);
}
.table-wrap {
	overflow-x: auto;
	border-radius: var(--radius-md);
}
.table-wrap:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}
.data-table {
	width: 100%;
	border-collapse: collapse;
	font-size: var(--text-fluid-sm);
}
.data-table th,
.data-table td {
	padding: var(--spacing-2) var(--spacing-3);
	text-align: left;
	border-bottom: 1px solid var(--color-border);
	white-space: nowrap;
}
.data-table th {
	color: var(--color-muted);
	font-weight: 500;
}
.mono {
	font-family: ui-monospace, monospace;
}
.value {
	max-width: 24rem;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
