<script lang="ts">
import { ParameterExperiencePage } from '#lib/components/experiences/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import type { ParameterState } from '#lib/experiences/parameter-experience.ts';
import { PIPE_SPECIFICATION_EXPERIENCE } from '#lib/experiences/pipe-specification-experience.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';
import ExperienceHeader from './ExperienceHeader.svelte';

interface Props {
	/** The state the address names, read leniently. */
	initial: ParameterState;
	/** What the address named that could not be used. */
	addressIssues: readonly ExperienceIssue[];
}

let { initial, addressIssues }: Props = $props();
/** `?webmcp=declarative` offers the form as a declarative WebMCP tool instead of the imperative site tools. */
const declarative = $derived(page.url.searchParams.get('webmcp') === 'declarative');
</script>

<PageContainer width="default" class="pt-7">
	<ExperienceHeader code="E2" title={PIPE_SPECIFICATION_EXPERIENCE.title} summary={PIPE_SPECIFICATION_EXPERIENCE.summary} />
	{#key declarative}
		<ParameterExperiencePage
			experience={PIPE_SPECIFICATION_EXPERIENCE}
			initial={initial}
			addressIssues={addressIssues}
			{declarative}
		>
			{#snippet result(value)}
				<dl class="facts" data-testid="pipe-result">
					<div><dt>{m.showcase_experiences_pipe_code()}</dt><dd><code>{value.code}</code></dd></div>
					<div><dt>{m.showcase_experiences_pipe_label()}</dt><dd>{value.label}</dd></div>
					<div><dt>{m.showcase_experiences_pipe_content()}</dt><dd>{value.contentLitres} l</dd></div>
				</dl>
			{/snippet}
		</ParameterExperiencePage>
	{/key}
</PageContainer>

<style>
	.facts {
		display: grid;
		gap: var(--spacing-2);
	}

	dt {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	dd {
		color: var(--color-heading);
		font-weight: 600;
	}
</style>
