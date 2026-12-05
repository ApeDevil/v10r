<script lang="ts">
import { ParameterExperiencePage } from '#lib/components/experiences/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import { HEAT_FLOW_CALCULATOR_EXPERIENCE } from '#lib/experiences/heat-flow-calculator-experience.ts';
import type { ParameterState } from '#lib/experiences/parameter-experience.ts';
import * as m from '#lib/paraglide/messages.js';
import ExperienceHeader from './ExperienceHeader.svelte';

interface Props {
	/** The state the address names, read leniently. */
	initial: ParameterState;
	/** What the address named that could not be used. */
	addressIssues: readonly ExperienceIssue[];
}

let { initial, addressIssues }: Props = $props();
</script>

<PageContainer width="default" class="pt-7">
	<ExperienceHeader
		code="E3"
		title={HEAT_FLOW_CALCULATOR_EXPERIENCE.title}
		summary={HEAT_FLOW_CALCULATOR_EXPERIENCE.summary}
	/>
	<ParameterExperiencePage experience={HEAT_FLOW_CALCULATOR_EXPERIENCE} initial={initial} addressIssues={addressIssues}>
		{#snippet result(value)}
			<dl class="facts" data-testid="calculator-result">
				<div><dt>{m.showcase_experiences_calc_flow()}</dt><dd>{value.volumeFlowLitresPerHour} l/h</dd></div>
				<div><dt>{m.showcase_experiences_calc_carnot()}</dt><dd>{value.carnotCop}</dd></div>
				<div><dt>{m.showcase_experiences_calc_cop()}</dt><dd>{value.estimatedCop}</dd></div>
				<div><dt>{m.showcase_experiences_calc_electric()}</dt><dd>{value.electricInputKw} kW</dd></div>
			</dl>
		{/snippet}
	</ParameterExperiencePage>
</PageContainer>

<style>
	.facts {
		display: grid;
		gap: var(--spacing-3);
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}

	dt {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	dd {
		font-size: var(--text-fluid-xl);
		color: var(--color-heading);
		font-weight: 600;
	}
</style>
