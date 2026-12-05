<script lang="ts">
import { GlyphFigure, ParameterExperiencePage } from '#lib/components/experiences/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import { GLYPH_TURNTABLE_EXPERIENCE, glyphName } from '#lib/experiences/glyph-turntable-experience.ts';
import type { ParameterState } from '#lib/experiences/parameter-experience.ts';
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
	<ExperienceHeader code="E4" title={GLYPH_TURNTABLE_EXPERIENCE.title} summary={GLYPH_TURNTABLE_EXPERIENCE.summary} />
	<ParameterExperiencePage
		experience={GLYPH_TURNTABLE_EXPERIENCE}
		initial={initial}
		addressIssues={addressIssues}
		hasPicture
	>
		{#snippet picture(values)}
			<GlyphFigure
				glyph={String(values.glyph)}
				yaw={Number(values.yaw)}
				size={Number(values.size)}
				label={glyphName(String(values.glyph))}
			/>
		{/snippet}
		{#snippet result(value)}
			<p><strong>{glyphName(value.glyph)}</strong>: {value.intent}</p>
			<p data-testid="glyph-detail" data-detail={value.detail}>{value.detail} · {value.yaw}°</p>
		{/snippet}
	</ParameterExperiencePage>
</PageContainer>
