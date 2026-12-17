<script lang="ts">
import { Button } from '#lib/components/primitives/button/index.ts';
import type { ReadingControlLabels, VoiceAssistanceLabels } from '#lib/read-aloud/labels.ts';
import { PAGE_READING_ROOT } from '#lib/read-aloud/prose.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import ReadAloud from './ReadAloud.svelte';
import ReadAloudPlayer from './ReadAloudPlayer.svelte';

let { labels, player }: { labels: VoiceAssistanceLabels; player: ReadingControlLabels } = $props();
const surface = useSurface();
const start = $derived({
	action: labels.pageStart,
	stop: labels.stop,
	noVoice: labels.noVoice,
	name: labels.pageStartAria,
	stopName: labels.pageStopAria,
	unavailableName: labels.pageSetupAria,
});
</script>

<section class="page-reading" data-page-reading-bar hidden aria-labelledby="page-reading-title" {...surface.attrs}>
	<div class="voice-head">
		<h2 id="page-reading-title">{labels.pageTitle}</h2>
		<Button variant="ghost" size="icon" type="button" data-page-reading="close" aria-label={labels.close}>
			<span class="i-lucide-x" aria-hidden="true"></span>
		</Button>
	</div>
	<p class="voice-quiet" data-page-reading-when="empty">{labels.pageEmpty}</p>
	<p data-page-reading-when="picking" role="status">{labels.pagePicking}</p>
	<div class="page-reading-row">
		<ReadAloud target={[PAGE_READING_ROOT]} labels={start} />
		<Button variant="ghost" size="sm" type="button" data-page-reading="pick" aria-pressed="false">
			{labels.pagePick}
		</Button>
		<Button variant="ghost" size="sm" type="button" data-page-reading="selection" hidden>
			{labels.pageSelection}
		</Button>
		<details class="page-reading-sections">
			<summary>{labels.pageSections}</summary>
			<div class="voice-options" data-page-reading-sections></div>
		</details>
		<Button variant="ghost" size="sm" type="button" data-page-reading="voices">
			<span class="i-lucide-settings-2" aria-hidden="true"></span>
			{labels.changeVoice}
		</Button>
		<Button variant="ghost" size="sm" type="button" data-page-reading="trouble">{labels.trouble}</Button>
	</div>
	<template data-page-reading-section>
		<Button variant="ghost" size="sm" type="button" data-page-reading="section"><span></span></Button>
	</template>
	<template data-read-aloud-player><ReadAloudPlayer labels={player} /></template>
</section>
