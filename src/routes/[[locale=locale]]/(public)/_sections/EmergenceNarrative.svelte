<script lang="ts">
import EmergencePicture from './EmergencePicture.svelte';
import type { EmergenceStory } from './emergence-story.ts';

let { story, readAloud }: { story: EmergenceStory; readAloud: string } = $props();
</script>

<section class="emergence" aria-labelledby="emergence-title" data-emergence>
	<svg class="em-marks" aria-hidden="true" focusable="false">
		<defs>
			{#each ['ink', 'faint', 'accent'] as tone}
				<marker id="em-dot-{tone}" class="em-mark-{tone}" viewBox="-4 -4 8 8" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse">
					<circle r="2.6" />
				</marker>
			{/each}
		</defs>
	</svg>
	<header class="home-band-header">
		<h2 class="home-band-title" id="emergence-title">{story.title}</h2>
		<p class="home-band-subtitle" id="emergence-lede">{story.lede}</p>
	</header>
	<div class="em-tools">
		<a class="em-skip focus-ring" href="#{story.after}">{story.skip} <span aria-hidden="true">↓</span></a>
		{@html readAloud}
	</div>
	<nav class="em-nav" aria-label={story.chaptersLabel}>
		<ol>
			{#each story.chapters as chapter, index (chapter.id)}
				<li><a href="#emergence-{chapter.id}" data-emergence-link><span class="em-number">{index + 1}</span> {chapter.title}</a></li>
			{/each}
		</ol>
	</nav>
	<div class="em-body">
		<div class="em-stage" data-emergence-stage hidden></div>
		<ol class="em-chapters">
			{#each story.chapters as chapter, index (chapter.id)}
				<li class="em-chapter" id="emergence-{chapter.id}" data-emergence-chapter>
					<h3 id="emergence-{chapter.id}-title"><span class="em-number">{index + 1}</span> {chapter.title}</h3>
					<p id="emergence-{chapter.id}-body">{chapter.body}</p>
					<figure class="em-still">
						<EmergencePicture picture={chapter.picture} label={chapter.pictureLabel} />
					</figure>
				</li>
			{/each}
		</ol>
	</div>
	<p class="em-identity"><span>{story.identity.classification}</span> <span aria-hidden="true">·</span> <span>{story.identity.tagline}</span></p>
</section>
