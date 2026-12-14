<script lang="ts">
import type { RungMark } from './teaching-figures.ts';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const proportion = $derived(view.figures.proportion);
const MARK = { floor: '■', added: '●' } as const;
const markWord = (mark: Exclude<RungMark, null>) => (mark === 'floor' ? copy.rpFloor : copy.rpAdded);
</script>

<section id="proportion" aria-labelledby="proportion-heading">
	<h2 id="proportion-heading" data-narration="always">{copy.rpHeading}</h2>
	<figure class="figure">
		<div class="scroll" data-read-aloud-skip>
			<table class="matrix proportion">
				<thead>
					<tr>
						<td></td>
						{#each proportion.changes as row (row.change)}<th scope="col" lang="en">{row.change}</th>{/each}
					</tr>
				</thead>
				<tbody>
					<tr><th scope="rowgroup" colspan="5">{copy.rpFactors}</th></tr>
					{#each proportion.factors as row (row.factor)}
						<tr>
							<th scope="row" lang="en">{row.factor}</th>
							{#each row.raisedBy as raised, index (index)}
								<td class="rp" data-mark={raised ? 'raises' : undefined}
									>{#if raised}<span aria-hidden="true">▲</span> {copy.rpRaises}{/if}</td
								>
							{/each}
						</tr>
					{/each}
					<tr>
						<th scope="row" lang="en">{proportion.cost.factor}</th>
						<td colspan="4" class="muted" lang="en">{proportion.cost.raisesWhen}</td>
					</tr>
				</tbody>
				<tbody>
					<tr><th scope="rowgroup" colspan="5">{copy.rpRungs}</th></tr>
					{#each proportion.rungs as row (row.rung)}
						<tr>
							<th scope="row" lang="en">{row.rung}</th>
							{#each row.marks as mark, index (index)}
								<td class="rp" data-mark={mark ?? undefined}
									>{#if mark}<span aria-hidden="true">{MARK[mark]}</span> {markWord(mark)}{/if}</td
								>
							{/each}
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">{copy.rpResidual}</th>
						{#each proportion.changes as row (row.change)}<td lang="en">{row.residual}</td>{/each}
					</tr>
				</tfoot>
			</table>
		</div>
		<figcaption>{copy.rpCaption} <span class="illustrative">{copy.rpReading}</span></figcaption>
	</figure>
	{#if view.hrefs.doctrine}
		<p class="muted" data-read-aloud-skip><a href="{view.hrefs.doctrine}#risk-factors">{copy.rpDetails}</a></p>
	{/if}
</section>
