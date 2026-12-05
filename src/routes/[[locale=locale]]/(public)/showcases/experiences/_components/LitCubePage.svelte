<script lang="ts">
import { LitCubeFigure, ParameterExperiencePage } from '#lib/components/experiences/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import { LIT_CUBE_EXPERIENCE } from '#lib/experiences/lit-cube-experience.ts';
import type { RenderingProbe } from '#lib/experiences/lit-cube-webgl.ts';
import type { ParameterState } from '#lib/experiences/parameter-experience.ts';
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

/** `?rendering=svg` skips WebGL so the fallback can be seen where WebGL works. */
const forceSvg = $derived(page.url.searchParams.get('rendering') === 'svg');
let probe = $state<RenderingProbe>();
</script>

<PageContainer width="default" class="pt-7">
	<ExperienceHeader code="E5" title={LIT_CUBE_EXPERIENCE.title} summary={LIT_CUBE_EXPERIENCE.summary} />
	<ParameterExperiencePage
		experience={LIT_CUBE_EXPERIENCE}
		initial={initial}
		addressIssues={addressIssues}
		hasPicture
		runtime={() => ({ rendering: probe?.path ?? 'unknown', ...(probe?.reason ? { renderingReason: probe.reason } : {}) })}
	>
		{#snippet picture(values)}
			<LitCubeFigure
				yaw={Number(values.yaw)}
				pitch={Number(values.pitch)}
				light={Number(values.light)}
				tone={String(values.tone)}
				label={m.showcase_experiences_cube_label({ yaw: String(values.yaw), pitch: String(values.pitch) })}
				{forceSvg}
				onprobe={(found) => (probe = found)}
			/>
		{/snippet}
		{#snippet result(value)}
			<p class="rendering" data-testid="rendering-path" data-path={probe?.path ?? 'pending'}>
				{#if probe}
					{m.showcase_experiences_cube_rendering({ path: probe.path })}
					{#if probe.reason}<span class="reason">{probe.reason}</span>{/if}
				{:else}
					{m.showcase_experiences_cube_probing()}
				{/if}
			</p>
			<p>{value.visible.map((face) => `${face.face} ${Math.round(face.light * 100)}%`).join(' · ')}</p>
		{/snippet}
	</ParameterExperiencePage>
</PageContainer>

<style>
	.rendering {
		font-weight: 600;
		color: var(--color-heading);
	}

	.reason {
		display: block;
		font-weight: 400;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}
</style>
