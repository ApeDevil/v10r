<script lang="ts">
/**
 * Resource entitlement and data meaning, at the end of Contracts: who may spend what, by caller class,
 * the four questions answered apart, the two lenses, and program #163's changes with their status and
 * the kind of figure behind each. The allocation and the questions are the allocation document's
 * (`docs/blueprint/abuse/resource-entitlement.md`), the rest the canonical page's, read in the build.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.allocation);
const allocation = $derived(view.allocation);
</script>

<section id="entitlement" aria-labelledby="entitlement-heading">
	<h2 id="entitlement-heading">{view.titles.entitlement}</h2>
	<p class="muted lead">{words.intro}</p>

	<p class="muted">{words.records}</p>
	<ul class="records">
		{#each allocation.records as record (record.id)}
			<li>
				<a href={record.href} lang="en">{record.title}</a>
				<span class="muted">{record.kind} · {view.copy.page.patternsMaturity} {record.maturity}</span>
				<p lang="en">{record.why}</p>
			</li>
		{/each}
	</ul>

	<h3>{words.allocation}</h3>
	<p class="muted">{words.allocationNote}</p>
	<div class="scroll">
		<table class="allocation">
			<thead>
				<tr>
					<th scope="col">{words.operation}</th>
					{#each allocation.classes as name (name)}<th scope="col" lang="en">{name}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each allocation.rows as row (row.operation)}
					<tr>
						<th scope="row"><code>{row.operation}</code><span class="muted" lang="en">{row.describe}</span></th>
						{#each row.cells as cell, index (index)}
							<td>
								<span class="tag" data-kind={cell.verdict}>{cell.name}</span>
								{#if cell.bound !== cell.verdict}<span class="muted" lang="en">{cell.bound}</span>{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<h3>{words.questions}</h3>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<td></td>
					<th scope="col">{words.answered}</th>
					<th scope="col">{words.never}</th>
				</tr>
			</thead>
			<tbody lang="en">
				{#each allocation.questions as row (row.question)}
					<tr>
						<th scope="row">{row.question}</th>
						<td>{row.answeredBy}</td>
						<td>{row.neverBy}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<h3>{words.lenses}</h3>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<td></td>
					{#each allocation.records as record (record.id)}<th scope="col">{record.title}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each allocation.lenses as row (row.aspect)}
					<tr>
						<th scope="row">{row.aspect}</th>
						<td>{row.entitlement}</td>
						<td>{row.meaning}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<h3>{words.changes}</h3>
	<p class="muted">{words.changesNote}</p>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th scope="col">{words.change}</th>
					<th scope="col">{words.before}</th>
					<th scope="col">{words.after}</th>
					<th scope="col">{words.figure}</th>
					<th scope="col">{words.status}</th>
				</tr>
			</thead>
			<tbody>
				{#each allocation.changes as row (row.change)}
					<tr>
						<th scope="row" lang="en">{row.change}</th>
						<td lang="en">{row.before}</td>
						<td lang="en">{row.after}</td>
						<td><span class="tag" data-kind={row.figure.kind}>{row.figure.name}</span></td>
						<td>{#if row.status}<span class="tag" data-kind={row.status.kind}>{row.status.name}</span>{/if}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if !allocation.deployed}<p class="muted">{words.noneDeployed}</p>{/if}

	<h3>{words.tradeoffs}</h3>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th scope="col">{words.choice}</th>
					<th scope="col">{words.saves}</th>
					<th scope="col">{words.loses}</th>
					<th scope="col">{words.held}</th>
				</tr>
			</thead>
			<tbody lang="en">
				{#each allocation.tradeoffs as row (row.choice)}
					<tr>
						<th scope="row">{row.choice}</th>
						<td>{row.saves}</td>
						<td>{row.loses}</td>
						<td>{row.heldBy}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if view.hrefs.allocation}<p><a href={view.hrefs.allocation}>{words.method}</a></p>{/if}
</section>
