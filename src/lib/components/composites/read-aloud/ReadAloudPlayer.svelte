<script lang="ts">
/**
 * The reading controls of a reading that plays: pause and resume, and the speed. Drawn once per
 * page, in the build, as the page's `<template data-read-aloud-player>` (`#lib/server/narration/`);
 * the narration (`#lib/read-aloud/narration.ts`) places a copy beside the control that reads, and
 * removes it when the reading ends, so a quiet page shows only its Read aloud controls. It holds no
 * state of its own: the narration shows the parts that are true (`hidden` on the others): pause's
 * icon and word while it plays, resume's while paused, and one speed of `READING_RATES`. It finds
 * them by position: pause, then speed, its words first, then the voice settings, which open Voice
 * Assistance. Its buttons look like the Read aloud control (`.read-aloud`, `read-aloud.css`).
 */
import { Button } from '#lib/components/primitives/button/index.ts';
import type { ReadingControlLabels } from '#lib/read-aloud/labels.ts';

let { labels }: { labels: ReadingControlLabels } = $props();
</script>

<span class="read-aloud-player" role="group" aria-label={labels.group}>
	<Button variant="ghost" size="sm" type="button" class="read-aloud" data-read-aloud-pause="">
		<span class="i-lucide-pause" aria-hidden="true"></span>
		<span class="i-lucide-play" aria-hidden="true" hidden></span>
		<span class="words">{labels.pause}</span>
		<span class="words" hidden>{labels.resume}</span>
	</Button>
	<Button variant="ghost" size="sm" type="button" class="read-aloud" data-read-aloud-speed="">
		<span class="words">{labels.speed}</span>
		{#each labels.rates as rate, index}
			<span hidden={index > 0}>{rate}</span>
		{/each}
	</Button>
	<Button
		variant="ghost"
		size="sm"
		type="button"
		class="read-aloud"
		data-read-aloud-settings=""
		aria-label={labels.settings}
	>
		<span class="i-lucide-settings-2" aria-hidden="true"></span>
	</Button>
</span>
