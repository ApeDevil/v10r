<script lang="ts">
import { GlyphFigure, ParameterExperiencePage } from '#lib/components/experiences/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import type { ParameterState } from '#lib/experiences/parameter-experience.ts';
import { STATIC_IMAGE_EXPERIENCE, STATIC_IMAGE_GLYPH } from '#lib/experiences/static-image-experience.ts';
import ExperienceHeader from './ExperienceHeader.svelte';

interface Props {
	/** The state the address names, read leniently. */
	initial: ParameterState;
	/** What the address named that could not be used. */
	addressIssues: readonly ExperienceIssue[];
}

let { initial, addressIssues }: Props = $props();
const alt = $derived(STATIC_IMAGE_EXPERIENCE.snapshot(initial).result?.alt ?? '');
</script>

<PageContainer width="default" class="pt-7">
	<ExperienceHeader code="E1" title={STATIC_IMAGE_EXPERIENCE.title} summary={STATIC_IMAGE_EXPERIENCE.summary} />
	<ParameterExperiencePage experience={STATIC_IMAGE_EXPERIENCE} initial={initial} addressIssues={addressIssues} hasPicture>
		{#snippet picture()}
			<GlyphFigure glyph={STATIC_IMAGE_GLYPH} size={320} label={alt} />
		{/snippet}
		{#snippet result(value)}
			<p data-testid="static-image-alt">{value.alt}</p>
		{/snippet}
	</ParameterExperiencePage>
</PageContainer>
