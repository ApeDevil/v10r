<script lang="ts">
import { untrack } from 'svelte';
import { Card } from '#lib/components/composites/index.ts';
import { TribeEntry } from '#lib/components/tribe/index.ts';
import { answerTribeRequestsWith } from '#lib/components/tribe/tribe-fetch.ts';
import { createDemoTribe, type DemoCast, type DemoReader } from '#lib/showcases/tribe/demo-tribe.ts';
import { TRIBE_ACTIONS } from '#lib/tribe/action.ts';

interface Props {
	story: { title: string; body: string };
	cast: DemoCast;
	reader: DemoReader;
	label: string;
	purpose: string;
}

let { story, cast, reader, label, purpose }: Props = $props();

const demo = createDemoTribe(
	untrack(() => cast),
	() => reader,
);
answerTribeRequestsWith(demo.answer);

export const letMemberWrite = () => demo.letMemberWrite();
</script>

<Card>
	<article>
		<h2>{story.title}</h2>
		<p>{story.body}</p>
	</article>
	<TribeEntry seed={{ type: 'story', id: 'lighthouse' }} actions={TRIBE_ACTIONS} {label} {purpose} />
</Card>

<style>
	article {
		display: grid;
		gap: var(--spacing-3);
		margin-block-end: var(--spacing-4);
	}

	p {
		margin: 0;
		max-width: 40rem;
	}
</style>
