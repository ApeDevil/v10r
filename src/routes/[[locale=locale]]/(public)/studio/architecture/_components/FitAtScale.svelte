<script lang="ts">
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/index.ts';
import type { FitAtScale } from '../fit-at-scale.ts';

let { fit }: { fit: FitAtScale } = $props();
const { copy } = $derived(fit);
</script>

<h2 id="fit-title">{copy.title}</h2>
<p class="section-lead">{copy.lead}</p>
<p class="note">{copy.illustrative}</p>
{#each fit.mixes as mix, index (mix.id)}
	<details class="mix" id={`fit-${mix.id}`} open={index === 0}>
		<summary><strong>{mix.title}</strong> <span class="note">{mix.mix}</span></summary>
		<div class="scroll">
			<Table>
				<Header>
					<Row>
						<HeaderCell>{copy.architecture}</HeaderCell>
						<HeaderCell>{copy.serves}</HeaderCell>
						<HeaderCell class="num">{copy.served}</HeaderCell>
						<HeaderCell>{copy.bindsFirst}</HeaderCell>
						<HeaderCell class="num">{copy.month}</HeaderCell>
						<HeaderCell class="num">{copy.standing}</HeaderCell>
					</Row>
				</Header>
				<Body>
					{#each mix.fits as row (row.id)}
						<Row>
							<Cell>{#if row.current}<strong>{row.title}</strong>{:else}{row.title}{/if}</Cell>
							<Cell>{row.serves}</Cell>
							<Cell class="num">{row.served}</Cell>
							<Cell>
								{#if row.bottleneck}
									<span lang="en">{row.bottleneck.label}</span>: <strong>{row.bottleneck.headroom}</strong>
									<span class="detail">{row.bottleneck.consequence ?? ''} · {row.bottleneck.kind}</span>
								{:else}—{/if}
							</Cell>
							<Cell class="num">{row.month}</Cell>
							<Cell class="num">{row.standing}</Cell>
						</Row>
					{/each}
				</Body>
			</Table>
		</div>
		<p class="moves-title">{copy.moves}</p>
		<ul class="moves">
			{#each mix.fits as row (row.id)}
				<li>
					<strong>{row.title}:</strong>
					{#if row.moves.length === 0}<span class="detail-inline">{copy.noMoves}</span>{/if}
					<ul>
						{#each row.moves as move}
							<li>
								{move.direction} → {move.to} ({move.constraint}): <span lang="en">{move.now}</span>,
								<strong>{move.position}</strong> <span lang="en">{move.range}</span>
								<span class="detail" lang="en">{move.signal}</span>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ul>
	</details>
{/each}
<p class="note">{copy.agents}</p>
<p><a class="lab-link" href={fit.lab}>{copy.labLink}</a></p>
