<script lang="ts">
/**
 * Data movement and data computation, below the lab in Trade-offs: the two lenses side by side, one
 * measured page view of this page read by class of bytes, and the trade-offs they share. Every row
 * is the canonical page's (`docs/foundation/cost-efficient-design.md`), read in the build; the
 * findings are the census reader's (`#lib/ced/movement-census.ts`). Drawn in the build like the
 * perspectives, with their classes; the canonical text is English and carries `lang="en"`.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.movement);
const movement = $derived(view.movement);
</script>

<section id="movement" aria-labelledby="movement-heading">
	<h2 id="movement-heading">{view.titles.movement}</h2>
	<p class="muted lead">{words.intro}</p>

	<h3>{words.lenses}</h3>
	<div class="scroll">
		<table class="bars" lang="en">
			<thead>
				<tr>
					<td></td>
					{#each movement.records as record (record.id)}<th scope="col">{record.title}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each movement.lenses as row (row.aspect)}
					<tr>
						<th scope="row">{row.aspect}</th>
						<td>{row.movement}</td>
						<td>{row.computation}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted">{words.records}</p>
	<ul class="records">
		{#each movement.records as record (record.id)}
			<li>
				<a href={record.href} lang="en">{record.title}</a>
				<span class="muted">{record.kind} · {view.copy.page.patternsMaturity} {record.maturity}</span>
				<p lang="en">{record.why}</p>
			</li>
		{/each}
	</ul>

	<h3>{words.census}</h3>
	<p><span class="tag" data-kind="local">{view.copy.perspectives.kindLocal}</span> <span class="muted">{words.censusNote}</span></p>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{words.transfer}</th>
					<th scope="col">{words.byteClass}</th>
					<th scope="col">{words.needed}</th>
					<th scope="col">{words.decoded}</th>
					<th scope="col">{words.encoded}</th>
					<th scope="col">{words.found}</th>
				</tr>
			</thead>
			<tbody>
				{#each movement.census as row (row.name)}
					<tr>
						<th scope="row" lang="en">{row.name}</th>
						<td lang="en">{row.byteClass}</td>
						<td lang="en">{row.neededBy}</td>
						<td><span class="bar" style="--share: {row.decoded.share}"></span>{row.decoded.text}</td>
						<td>{row.encoded}</td>
						<td>
							{#if row.beforeUse}<span class="tag" data-kind="defect">{words.beforeUse}</span>{/if}
							{#if !row.bounded}<span class="tag" data-kind="defect">{words.noCeiling}</span>{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted">{movement.totals}</p>

	<h3>{words.tradeoffs}</h3>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{words.tradeoff}</th>
					<th scope="col">{words.movesLess}</th>
					<th scope="col">{words.computesMore}</th>
					<th scope="col">{words.pays}</th>
				</tr>
			</thead>
			<tbody lang="en">
				{#each movement.tradeoffs as row (row.tradeoff)}
					<tr>
						<th scope="row">{row.tradeoff}</th>
						<td>{row.movesLess}</td>
						<td>{row.computesMore}</td>
						<td>{row.pays}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if view.hrefs.lenses}<p><a href={view.hrefs.lenses}>{words.method}</a></p>{/if}
</section>
