<script lang="ts">
import type { AssuranceCopy } from '../page-copy.ts';

let { copy }: { copy: AssuranceCopy } = $props();

const levels = $derived([
	{ decided: copy.vmNeeds, checked: copy.vmAcceptance, relation: copy.vmValidates },
	{ decided: copy.vmRequirements, checked: copy.vmSystem, relation: copy.vmVerifies },
	{ decided: copy.vmDesign, checked: copy.vmIntegration, relation: copy.vmVerifies },
	{ decided: copy.vmDetail, checked: copy.vmUnit, relation: copy.vmVerifies },
]);
</script>

<div class="v-shape">
	<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
		<path d="M14 8 50 92 86 8" vector-effect="non-scaling-stroke" />
	</svg>
	<ol aria-label={copy.leadAria}>
		{#each levels as level, depth (level.decided)}
			<li style="--depth: {depth}">
				<strong>{level.decided}</strong> <span>{level.relation}</span> <strong>{level.checked}</strong>
			</li>
		{/each}
		<li class="v-shape-base"><strong>{copy.vmCode}</strong></li>
	</ol>
</div>
