<script lang="ts">
import HologramTalkPlayer from '#lib/components/3d/holograms/HologramTalkPlayer.svelte';
import type { TalkStage } from '#lib/components/3d/holograms/talk-stage.ts';
import { ToggleGroup } from '#lib/components/primitives/toggle-group/index.ts';
import { FEATURE_IDS, type FeatureId } from '#lib/showcases/3d/velo/adaptive-feature-supply-talk.ts';
import { loudnessOf, type VeloNarration } from '#lib/showcases/3d/velo/velo-narration.ts';
import { VELO_TALK_IDS, type VeloTalkId, type VeloWords, veloTalk } from '#lib/showcases/3d/velo/velo-talks.ts';

interface Props {
	words: VeloWords;
	/** The figure for each composition: phones get a lighter one. */
	figures: Record<'wide' | 'tall', string>;
	/** What he says; it exists for the first talk only. */
	narration?: VeloNarration;
	posters?: Partial<Record<'wide' | 'tall', string>>;
	onready?: (stage: TalkStage) => void;
}

let { words, figures, narration, posters = {}, onready }: Props = $props();

const WIDE_FROM = 640;

let width = $state(0);
let player = $state<{ showBeat(id: string): void }>();
let explained = $state<VeloTalkId>('supply');
let feature = $state<FeatureId>('charts');

const composition = $derived(width >= WIDE_FROM ? 'wide' : 'tall');
const spoken = $derived(explained === 'supply' ? narration : undefined);
const talk = $derived({
	...veloTalk(explained, words, feature, composition),
	speech: spoken && loudnessOf(spoken),
});

function choose(next: string) {
	if (!next || next === feature) return;
	feature = next as FeatureId;
	player?.showBeat('request');
}

function explain(next: string) {
	if (!next || next === explained) return;
	explained = next as VeloTalkId;
	player?.showBeat(next === 'supply' ? 'overload' : 'question');
}
</script>

<div class="talks" bind:clientWidth={width}>
	{#if width > 0}
		<HologramTalkPlayer
			bind:this={player}
			{talk}
			figure={figures[composition]}
			voice={spoken?.voice}
			words={words.player}
			poster={posters[composition]}
			{onready}
		>
			{#snippet choices()}
				<div class="choice" role="group" aria-label={words.player.talks}>
					<ToggleGroup
						items={VELO_TALK_IDS.map((id) => ({ value: id, label: words[id].title }))}
						bind:value={() => explained, explain}
						class="flex-wrap"
					/>
				</div>
				{#if explained === 'supply'}
					<div class="choice">
						<span id="velo-feature">{words.player.feature}</span>
						<ToggleGroup
							items={FEATURE_IDS.map((id) => ({ value: id, label: words.supply.features[id] }))}
							bind:value={() => feature, choose}
							size="sm"
							class="flex-wrap"
						/>
					</div>
				{/if}
			{/snippet}
		</HologramTalkPlayer>
	{/if}
</div>

<style>
	.talks {
		container-type: inline-size;
	}

	.choice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-sm);
	}
</style>
