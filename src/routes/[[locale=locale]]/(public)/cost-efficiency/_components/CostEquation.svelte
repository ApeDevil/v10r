<script lang="ts">
import type { CostEquationView } from '../cost-equation.ts';

let { equation }: { equation: CostEquationView } = $props();
</script>

<div class="cost-equation">
	<p class="lead-label">{equation.cost} <span aria-hidden="true">=</span></p>
	<ol class="equation-terms">
		{#each equation.terms as term (term.id)}
			<li data-term={term.id}>
				<svg viewBox="0 0 96 40" aria-hidden="true" focusable="false">
					{#if term.id === 'demand'}
						<circle cx="48" cy="12" r="7" /><path d="M34 36c0-18 28-18 28 0" />
					{:else if term.id === 'amplification'}
						<path d="M12 20 84 5M12 20 84 13M12 20h72M12 20l72 7M12 20l72 15" /><circle cx="12" cy="20" r="6" class="solid" />
					{:else if term.id === 'resources'}
						<path d="M22 36V22h12v14M42 36V6h12v30M62 36V15h12v21M14 36h68" />
					{:else}
						<ellipse cx="48" cy="10" rx="17" ry="6" /><path d="M31 10v8c0 8 34 8 34 0v-8M31 18v8c0 8 34 8 34 0v-8" />
					{/if}
				</svg>
				<strong>{term.name}</strong>
				{#if term.questions.length > 0}
					<ul>
						{#each term.questions as question (question.position)}
							<li><b>{question.position}</b> {question.ask}</li>
						{/each}
					</ul>
				{:else}
					<em>{equation.given}</em>
				{/if}
			</li>
		{/each}
	</ol>
	<p class="equation-proof"><b>{equation.proof.position}</b> {equation.proof.ask}</p>
	<p class="lead-note">{equation.note}</p>
</div>
