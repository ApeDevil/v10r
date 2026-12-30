<!--
@component
The drawing of some cells of a sheet. It follows them, and holds nothing of its own.
-->
<script lang="ts">
import type { SpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import { IconButton } from '#lib/components/primitives/index.ts';
import BarChart from '#lib/components/viz/chart/bar/BarChart.svelte';
import LineChart from '#lib/components/viz/chart/line/LineChart.svelte';
import { chartSeries, type SheetChart } from '#lib/desk/sheet-chart.ts';
import * as m from '#lib/paraglide/messages.js';

let { sheet, chart }: { sheet: SpreadsheetState; chart: SheetChart } = $props();

const series = $derived(chartSeries(chart.range, (col, row) => sheet.getCell(col, row)?.value ?? null));
const title = $derived(series?.title || m.workspace_sheet_chart({ range: chart.range }));
const data = $derived({
	labels: series?.points.map(({ name }) => name) ?? [],
	datasets: [
		{
			label: title,
			data: series?.points.map(({ value }) => value) ?? [],
			backgroundColor: 'var(--chart-1)',
			borderColor: 'var(--chart-1)',
			borderRadius: 4,
			maxBarThickness: 28,
		},
	],
});
const written = (value: string | number) => sheet.notation.number(Number(value));
const plugins = {
	legend: { display: false },
	tooltip: { callbacks: { label: ({ raw }: { raw: unknown }) => written(Number(raw)) } },
};
const shared = { maintainAspectRatio: false, plugins };
</script>

<section aria-label={m.workspace_sheet_chart({ range: chart.range })}>
	<header>
		<h3>{title}</h3>
		<IconButton
			size="sm"
			icon="i-lucide-x"
			label={m.workspace_sheet_remove_chart()}
			title={m.workspace_sheet_remove_chart()}
			disabled={sheet.readonly}
			onclick={() => sheet.removeChart()}
		/>
	</header>
	{#if !series}
		<p>{m.workspace_sheet_chart_empty({ range: chart.range })}</p>
	{:else if chart.kind === 'bars'}
		<BarChart {data} options={shared} aspect="auto" class="h-48" ariaLabel={title} />
	{:else}
		<LineChart {data} options={shared} aspect="auto" class="h-48" ariaLabel={title} />
	{/if}
</section>

<style>
	section {
		flex-shrink: 0;
		max-height: 50%;
		padding: var(--spacing-2) var(--spacing-3);
		overflow: auto;
		border-top: 1px solid var(--color-border);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-2);
	}

	h3,
	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
	}

	p {
		color: var(--color-muted);
	}
</style>
