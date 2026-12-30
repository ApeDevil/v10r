<script lang="ts">
import HologramTalkPlayer from '#lib/components/3d/holograms/HologramTalkPlayer.svelte';
import type { TalkStage } from '#lib/components/3d/holograms/talk-stage.ts';
import { ToggleGroup } from '#lib/components/primitives/toggle-group/index.ts';
import { FEATURE_IDS, type FeatureId } from '#lib/showcases/3d/velo/adaptive-feature-supply-talk.ts';
import { VELO_STAGE_VIEWS } from '#lib/showcases/3d/velo/velo-stage-views.ts';
import { VELO_TALK_IDS, type VeloTalkId, type VeloWords, veloTalk } from '#lib/showcases/3d/velo/velo-talks.ts';

interface Props {
	words: VeloWords;
	figure: string | ArrayBuffer;
	posters?: Partial<Record<'wide' | 'tall', string>>;
	onready?: (stage: TalkStage) => void;
}

let { words, figure, posters = {}, onready }: Props = $props();

const WIDE_FROM = 640;

let width = $state(0);
let player = $state<{ showBeat(id: string): void }>();
let explained = $state<VeloTalkId>('supply');
let feature = $state<FeatureId>('charts');

const composition = $derived(width >= WIDE_FROM ? 'wide' : 'tall');
const talk = $derived(veloTalk(explained, words, feature, composition));

function choose(next: string) {
	if (!next || next === feature) return;
	feature = next as FeatureId;
	player?.showBeat('request');
}

function explain(next: string) {
	if (!next || next === explained) return;
	explained = next as VeloTalkId;
	player?.showBeat('question');
}
</script>

<div class="talks" bind:clientWidth={width}>
	{#if width > 0}
		<HologramTalkPlayer
			bind:this={player}
			{talk}
			view={VELO_STAGE_VIEWS[composition]}
			{figure}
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
