<script lang="ts">
/**
 * Trade-offs, as the file carries it: the lab's default scenario, computed in the build by the same
 * engine the lab runs in the browser. The lab itself follows (`+page.svelte`), and replaces this when
 * it has loaded.
 */
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const lab = $derived(view.copy.lab);
</script>

<div class="lab-static">
	<p class="muted lead">{lab.intro}</p>
	<p class="muted">{view.copy.perspectives.labStatic}</p>
	<h3>{lab.resources.replace('{views}', view.lab.views)}</h3>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{lab.unit}</th>
					{#each view.lab.deliveries as delivery (delivery.delivery)}<th scope="col" data-delivery={delivery.delivery}>{delivery.name}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each view.lab.rows as row (row.unit)}
					<tr>
						<th scope="row">{row.unit}</th>
						{#each row.cells as cell, index (index)}
							<td data-delivery={view.lab.deliveries[index].delivery}><span class="bar" style="--share: {cell.share}"></span>{cell.text}</td>
						{/each}
					</tr>
				{/each}
				<tr>
					<th scope="row">{lab.total}</th>
					{#each view.lab.totals as total, index (index)}<td><strong>{total}</strong></td>{/each}
				</tr>
			</tbody>
		</table>
	</div>
	<p class="muted">{lab.zeroInvocations} {lab.moneyIntro} {lab.omitted}</p>
</div>
