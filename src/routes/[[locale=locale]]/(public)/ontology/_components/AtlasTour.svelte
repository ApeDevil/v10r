<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import { atlasTour } from '#lib/ontology/atlas-tour.ts';

interface Props {
	focus: string | null;
	records: { id: string; title: string }[];
	relationships: { from: string; to: string }[];
	landmarks: string[];
	recordHref: (id: string) => string;
	leaveHref: string;
	term: (english: string) => string;
}

let { focus = $bindable(), records, relationships, landmarks, recordHref, leaveHref, term }: Props = $props();

let card: HTMLElement | undefined = $state();
let at = $state(0);
const stops = $derived(atlasTour(records, relationships, landmarks, term));
const stop = $derived(stops[at]);
const last = $derived(at === stops.length - 1);
$effect(() => {
	focus = stop.focus;
});
$effect(() => card?.scrollIntoView());
</script>

<aside bind:this={card} aria-label={term('How to read this map')}>
	<p class="count">{at + 1} / {stops.length}</p>
	<div aria-live="polite">
		<h2>{stop.title}</h2>
		<p>{stop.text}</p>
	</div>
	<div class="steps">
		{#if at > 0}<Button size="sm" variant="outline" onclick={() => (at -= 1)}>{term('Back')}</Button>{/if}
		{#if last}
			<Button size="sm" href={leaveHref} data-sveltekit-reset="false">{term('Explore the map')}</Button>
		{:else}
			<Button size="sm" onclick={() => (at += 1)}>{term('Next')}</Button>
			{#if stop.focus && landmarks.includes(stop.focus)}
				<a href={recordHref(stop.focus)}>{term('Open it')}</a>
			{/if}
			<a href={leaveHref} data-sveltekit-reset="false">{term('Leave the tour')}</a>
		{/if}
	</div>
</aside>

<style>
	aside {
		position: absolute;
		scroll-margin-top: var(--spacing-3);
		z-index: 1;
		top: var(--spacing-3);
		right: var(--spacing-3);
		width: 20rem;
		padding: var(--spacing-4);
		border: 1px solid var(--color-fg);
		background: var(--surface-1);
	}
	.count {
		margin: 0;
		color: var(--color-muted);
		font-size: var(--text-xs);
	}
	h2 {
		margin: var(--spacing-1) 0 var(--spacing-2);
		font-size: var(--text-h2);
		line-height: 1.2;
	}
	p {
		margin: 0;
	}
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-3);
		align-items: center;
		margin-top: var(--spacing-3);
		font-size: var(--text-sm);
	}
	a {
		color: var(--color-primary);
	}
	@media (max-width: 1100px) {
		aside {
			position: static;
			width: auto;
			min-height: 12rem;
			margin-bottom: var(--spacing-8);
		}
	}
</style>
