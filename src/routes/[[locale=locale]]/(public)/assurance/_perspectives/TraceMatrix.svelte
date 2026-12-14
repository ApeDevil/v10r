<script lang="ts">
import { CLAIM_STATUSES } from './teaching-figures.ts';
import { STATUS_COPY, STATUS_MARK } from './trace-status.ts';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const trace = $derived(view.figures.trace);
</script>

<section id="trace" aria-labelledby="trace-heading">
	<h2 id="trace-heading">{copy.tmHeading}</h2>
	<p>{copy.tmCaption}</p>
	<div class="scroll">
		<table class="matrix">
			<thead>
				<tr>
					<th scope="col">{copy.tmClaim}</th>
					{#each trace.records as record (record.id)}<th scope="col" lang="en">{record.title}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each trace.rows as row (row.claim)}
					<tr>
						<th scope="row" lang="en"><code>{row.claim}</code></th>
						{#each row.cells as cell (cell.record)}
							<td class="trace" data-status={cell.status}>
								<span aria-hidden="true">{STATUS_MARK[cell.status]}</span>
								{copy[STATUS_COPY[cell.status]]}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="trace-legend" data-read-aloud-skip>
		{#if !trace.library}<span>{copy.tmRefused}</span>{:else}<span class="cell-label">{copy.tmLibrary}</span>{/if}
		{#each CLAIM_STATUSES as status (status)}<span class="trace" data-status={status}
				><span aria-hidden="true">{STATUS_MARK[status]}</span>
				{copy[STATUS_COPY[status]]}{#if trace.library?.[status] !== undefined}: {trace.library[status]}{/if}</span
			>{/each}
	</p>
</section>
