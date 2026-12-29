<script lang="ts">
import { onMount } from 'svelte';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import ReadAloudPlayer from '#lib/components/composites/read-aloud/ReadAloudPlayer.svelte';
import { getLocale } from '#lib/i18n/index.ts';
import { attachReadAloud, stopReadAloud } from '#lib/read-aloud/attach.ts';
import { readAloudLabels, readingControlLabels } from '#lib/read-aloud/labels.ts';
import { PROSE_BLOCK_TAGS } from '#lib/read-aloud/prose.ts';
import { proseLanguage } from '#lib/read-aloud/prose-language.ts';
import { readableSegments } from '#lib/read-aloud/readable-text.ts';

interface Props {
	/** The ids of the answer's prose, in reading order. */
	target: readonly string[];
}

let { target }: Props = $props();

const NAME_LENGTH = 60;
const HAS_WORDS = /\p{L}/u;

let root: HTMLElement | undefined = $state();
let opening: string | undefined = $state();

const locale = getLocale();

onMount(() => {
	const answer = target.flatMap((id) => document.getElementById(id) ?? []);
	const spoken = readableSegments(answer, locale).filter(({ text }) => HAS_WORDS.test(text));
	if (spoken.length === 0) return;
	declareLanguages(answer, spoken.map(({ text }) => text).join(' '));
	opening = shortened(spoken[0].text);
});

$effect(() => {
	if (!root) return;
	const reading = root;
	const detach = attachReadAloud(reading);
	const shown = new ResizeObserver(() => {
		if (reading.offsetParent === null) stopReadAloud(reading);
	});
	shown.observe(reading);
	return () => {
		shown.disconnect();
		detach();
	};
});

function declareLanguages(answer: readonly HTMLElement[], text: string) {
	const language = proseLanguage(text);
	for (const prose of answer) {
		if (language) prose.lang = language;
		for (const block of prose.querySelectorAll<HTMLElement>(PROSE_BLOCK_TAGS.join())) {
			const own = block.querySelector('pre, table') ? undefined : proseLanguage(block.textContent ?? '');
			if (own && own !== language) block.lang = own;
		}
	}
}

function shortened(text: string): string {
	if (text.length <= NAME_LENGTH) return text;
	return `${text.slice(0, NAME_LENGTH).replace(/\s+\S*$/u, '')}…`;
}
</script>

{#if opening}
	<div bind:this={root} class="answer-reading">
		<ReadAloud {target} labels={readAloudLabels(opening, locale)} />
		<template data-read-aloud-player>
			<ReadAloudPlayer labels={readingControlLabels(locale)} />
		</template>
	</div>
{/if}

<style>
	.answer-reading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		min-width: 13rem;
		container-type: inline-size;
	}

	.answer-reading :global(.read-aloud-player) {
		flex-basis: auto;
	}
</style>
