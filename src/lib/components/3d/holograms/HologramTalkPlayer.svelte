<!--
@component
Plays one hologram talk with Velo: picture, captions and controls. It knows no pattern; the talk,
its view and its words come from outside. Three.js and the figure load on the first press of Play.
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import { untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import { Button } from '#lib/components/primitives/button/index.ts';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import { Slider } from '#lib/components/primitives/slider/index.ts';
import { PLAYBACK_SPEEDS, type PlaybackSpeed } from '#lib/explainers/explainer-playback.ts';
import { beatAt, type HologramTalk, stillOf } from '#lib/holograms/hologram-talk.ts';
import { easierThan, PictureWatch, type StageQuality } from '#lib/holograms/stage-quality.ts';
import { scoreOf } from '#lib/holograms/talk-score.ts';
import { browser } from '$app/env';
import { PlaybackClock } from '../explainers/playback-clock.state.svelte.ts';
import { webglAvailable } from '../glyphs/glyph-render-backend.ts';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';
import type { TalkAudio } from './talk-audio.ts';
import type { TalkStage } from './talk-stage.ts';

interface PlayerWords {
	play: string;
	pause: string;
	replay: string;
	previous: string;
	next: string;
	position: string;
	speed: string;
	loading: string;
	unavailable: string;
	turn: string;
	step: string;
	voice: string;
	effects: string;
	subtitles: string;
}

interface Props {
	talk: HologramTalk;
	/** Where the figure's GLB is, or the file itself. */
	figure: string | ArrayBuffer;
	words: PlayerWords;
	/** Where the recording of his voice is that runs along the whole talk. */
	voice?: string;
	poster?: string;
	/** Further controls of the talk, such as what to explain. */
	choices?: Snippet;
	/** Told whenever the canvas is ready, for filming and measuring. */
	onready?: (stage: TalkStage) => void;
}

let { talk, figure, words, voice, poster, choices, onready }: Props = $props();

const PICTURES_PER_SECOND = 60;
const DRAG_TO_RADIANS = 0.004;

const calm = new MediaQuery('(prefers-reduced-motion: reduce)');
const clock = new PlaybackClock(0, undefined, PICTURES_PER_SECOND);
const watch = new PictureWatch();
let canvas = $state<HTMLCanvasElement>();
let frame = $state<HTMLElement>();
let stage = $state.raw<TalkStage>();
let audio = $state.raw<TalkAudio>();
let hearing = $state({ voice: true, effects: true });
let subtitles = $state(true);
let phase = $state<'waiting' | 'loading' | 'ready' | 'unavailable'>('waiting');
let quality: StageQuality = 'full';
let size = $state.raw({ width: 0, height: 0 });
let dragged: { from: number; orbit: number } | undefined;

const still = $derived(calm.current);
const seconds = $derived(Math.min(clock.playback.elapsed, talk.seconds));
const beat = $derived(beatAt(talk, seconds));
const ended = $derived(clock.playback.elapsed >= talk.seconds);
const playing = $derived(clock.playback.playing && !ended);
const stepName = $derived(words.step.replace('{step}', String(beat + 1)).replace('{steps}', String(talk.beats.length)));

$effect(() => {
	if (still) untrack(pause);
});

$effect(() => {
	if (!frame) return;
	const measure = new ResizeObserver(([entry]) => {
		size = { width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) };
	});
	measure.observe(frame);
	const stop = untrack(() => clock.watch(frame as HTMLElement));
	return () => {
		measure.disconnect();
		stop();
	};
});

$effect(() => () => untrack(() => stage)?.dispose());

$effect(() => {
	if (phase !== 'ready' || still) return;
	const source = voice;
	let current: TalkAudio | undefined;
	let left = false;
	void import('./talk-audio.ts').then(({ TalkAudio }) => {
		if (left) return;
		current = new TalkAudio(source);
		audio = current;
	});
	return () => {
		left = true;
		current?.dispose();
		audio = undefined;
	};
});

$effect(() => {
	if (audio) audio.score = scoreOf(talk);
});

$effect(() => {
	if (audio) audio.hearing = { ...hearing };
});

$effect(() => {
	audio?.follow(seconds, playing, clock.playback.speed);
});

$effect(() => {
	stage?.setTalk(talk);
});

$effect(() => {
	if (stage && size.width > 0) stage.resize(size.width, size.height, devicePixelRatio);
});

$effect(() => {
	void size;
	void talk;
	stage?.draw(seconds);
	if (!playing) {
		watch.pause();
		return;
	}
	if (quality !== 'light' && stage && watch.late(performance.now(), 1000 / PICTURES_PER_SECOND)) {
		quality = easierThan(quality);
		stage.quality = quality;
	}
});

$effect(() => {
	if (ended && clock.playback.playing) untrack(pause);
});

const goTo = (elapsed: number) => clock.set({ ...clock.playback, elapsed });
const pause = () => clock.set({ ...clock.playback, playing: false });

async function open() {
	if (!browser || !canvas || phase !== 'waiting') return;
	if (!webglAvailable({ acceptSoftware: true })) {
		phase = 'unavailable';
		return;
	}
	phase = 'loading';
	try {
		const { openStage } = await import('./open-stage.ts');
		stage = await openStage(canvas, figure, getComputedStyle(canvas).fontFamily);
		phase = 'ready';
		onready?.(stage);
	} catch {
		phase = 'unavailable';
	}
}

async function play() {
	await open();
	if (phase !== 'ready') return;
	if (still) {
		goTo(stillOf(talk, 0));
		return;
	}
	clock.set({ ...clock.playback, playing: true, elapsed: ended ? 0 : clock.playback.elapsed });
}

async function step(by: 1 | -1) {
	await open();
	const target = Math.min(talk.beats.length - 1, Math.max(0, beat + by));
	goTo(playing ? talk.beats[target].start : stillOf(talk, target));
}

function changeSpeed() {
	const next = (PLAYBACK_SPEEDS.indexOf(clock.playback.speed) + 1) % PLAYBACK_SPEEDS.length;
	clock.set({ ...clock.playback, speed: PLAYBACK_SPEEDS[next] as PlaybackSpeed });
}

function turnView(event: PointerEvent) {
	if (!dragged || !stage) return;
	stage.orbit = dragged.orbit - (event.clientX - dragged.from) * DRAG_TO_RADIANS;
	if (!playing) stage.draw(seconds);
}

function takeHold(event: PointerEvent) {
	if (!stage) return;
	dragged = { from: event.clientX, orbit: stage.orbit };
	(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

/** Moves the talk to a beat, for owners that changed what the talk is about. */
export function showBeat(id: string) {
	const at = talk.beats.findIndex((b) => b.id === id);
	if (at === -1 || phase !== 'ready') return;
	goTo(playing ? talk.beats[at].start : stillOf(talk, at));
}
</script>

<section class="player" aria-label={talk.title}>
	<div
		class="stage"
		class:open={phase === 'ready'}
		bind:this={frame}
		role="img"
		style:--stage-ground={HOLOGRAM_STAGE_COLORS.backdropMiddle}
		style:--stage-text={HOLOGRAM_TONES.ivory}
		aria-label="{talk.title}: {talk.beats[beat].caption}"
		onpointerdown={takeHold}
		onpointermove={turnView}
		onpointerup={() => (dragged = undefined)}
		onpointercancel={() => (dragged = undefined)}
	>
		{#if poster && phase !== 'ready'}
			<img src={poster} alt="" class="poster" />
		{/if}
		<canvas bind:this={canvas} class:shown={phase === 'ready'}></canvas>
		{#if phase === 'waiting'}
			<div class="cover">
				<Button size="lg" icon="i-lucide-play" onclick={play}>{words.play}</Button>
			</div>
		{:else if phase === 'loading'}
			<p class="cover" role="status">{words.loading}</p>
		{/if}
	</div>

	{#if phase === 'unavailable'}
		<p role="status">{words.unavailable}</p>
		<ol class="transcript">
			{#each talk.beats as { id, caption } (id)}
				<li>{caption}</li>
			{/each}
		</ol>
	{:else}
		<p class="caption" class:unseen={!subtitles} aria-live={playing ? 'off' : 'polite'}>{talk.beats[beat].caption}</p>
		<div class="controls">
			<IconButton size="md" icon="i-lucide-chevron-left" label={words.previous} disabled={beat === 0} onclick={() => step(-1)} />
			{#if !still}
				<IconButton
					size="md"
					variant="outline"
					icon={playing ? 'i-lucide-pause' : 'i-lucide-play'}
					label={playing ? words.pause : ended ? words.replay : words.play}
					onclick={() => (playing ? pause() : play())}
				/>
			{/if}
			<IconButton
				size="md"
				icon="i-lucide-chevron-right"
				label={words.next}
				disabled={beat === talk.beats.length - 1}
				onclick={() => step(1)}
			/>
			<div class="position">
				<Slider
					bind:value={() => [seconds], ([moment]) => { if (phase === 'ready') goTo(moment); }}
					min={0}
					max={talk.seconds}
					step={0.1}
					disabled={phase !== 'ready'}
					label={words.position}
					valueText={stepName}
				/>
			</div>
			<span class="step">{stepName}</span>
			{#if voice && !still}
				<IconButton
					size="md"
					icon={hearing.voice ? 'i-lucide-mic' : 'i-lucide-mic-off'}
					label={words.voice}
					title={words.voice}
					pressed={hearing.voice}
					onclick={() => (hearing.voice = !hearing.voice)}
				/>
			{/if}
			{#if !still}
				<IconButton
					size="md"
					icon={hearing.effects ? 'i-lucide-volume-2' : 'i-lucide-volume-x'}
					label={words.effects}
					title={words.effects}
					pressed={hearing.effects}
					onclick={() => (hearing.effects = !hearing.effects)}
				/>
			{/if}
			<IconButton
				size="md"
				icon={subtitles ? 'i-lucide-captions' : 'i-lucide-captions-off'}
				label={words.subtitles}
				title={words.subtitles}
				pressed={subtitles}
				onclick={() => (subtitles = !subtitles)}
			/>
			{#if !still}
				<Button variant="outline" size="sm" aria-label="{words.speed}: {clock.playback.speed}×" onclick={changeSpeed}>
					{clock.playback.speed}×
				</Button>
			{/if}
		</div>
		<div class="choices">
			{@render choices?.()}
			<p class="hint">{words.turn}</p>
		</div>
	{/if}
</section>

<style>
	.player {
		display: grid;
		gap: var(--spacing-3);
	}

	.stage {
		position: relative;
		overflow: hidden;
		aspect-ratio: 16 / 9;
		border-radius: var(--radius-lg);
		background: var(--stage-ground);
		touch-action: pan-y;
		user-select: none;
	}

	.stage.open {
		cursor: ew-resize;
	}

	canvas,
	.poster {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.poster {
		object-fit: cover;
	}

	canvas {
		opacity: 0;
		transition: opacity var(--duration-normal) var(--ease-default);
	}

	canvas.shown {
		opacity: 1;
	}

	.cover {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		margin: 0;
		color: var(--stage-text);
	}

	.caption {
		min-height: 2lh;
		margin: 0;
		max-width: 60ch;
		font-size: var(--text-fluid-lg);
		text-wrap: pretty;
	}

	.caption.unseen {
		opacity: 0;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.position {
		flex: 1;
		min-width: 4rem;
		padding-inline: var(--spacing-2);
	}

	.step,
	.hint {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		font-variant-numeric: tabular-nums;
	}

	.hint {
		margin: 0;
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
	}

	.transcript {
		display: grid;
		gap: var(--spacing-2);
		padding-inline-start: 1.5em;
	}

	@container (max-width: 40rem) {
		.stage {
			aspect-ratio: 118 / 208;
			max-height: 78svh;
			margin-inline: auto;
			width: 100%;
		}

		.caption {
			min-height: 5lh;
		}
	}
</style>
