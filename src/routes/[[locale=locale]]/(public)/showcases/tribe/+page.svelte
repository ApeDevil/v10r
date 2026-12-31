<script lang="ts">
import { FormField, SampleDataNotice } from '#lib/components/composites/index.ts';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import { Button, Input, Switch } from '#lib/components/primitives/index.ts';
import type { FollowNotice } from '#lib/showcases/tribe/demo-tribe.ts';
import DemoSeed from './_sections/DemoSeed.svelte';

const LABEL_MAX_LENGTH = 40;

let { data } = $props();
const copy = $derived(data.copy);

let round = $state(0);
let label = $derived(copy.label);
let isSignedIn = $state(true);
let hasProvenAge = $state(false);
let news = $state('');
let demoSeed = $state<{ letMemberWrite: () => FollowNotice }>();

function letMemberWrite() {
	if (demoSeed) news = copy.notices[demoSeed.letMemberWrite()];
}

function startAgain() {
	round++;
	label = copy.label;
	isSignedIn = true;
	hasProvenAge = false;
	news = copy.restarted;
}
</script>

<ShowcaseLayout>
	<div class="page">
		<p class="lede">{copy.lede}</p>
		<SampleDataNotice>{copy.notice}</SampleDataNotice>

		{#key round}
			<DemoSeed
				bind:this={demoSeed}
				story={copy.story}
				cast={copy.cast}
				reader={{ isSignedIn, hasProvenAge }}
				label={label.trim() || copy.label}
				purpose={copy.purpose}
			/>
		{/key}

		<div class="actions">
			<Button variant="outline" icon="i-lucide-users" onclick={letMemberWrite}>{copy.letMemberWrite}</Button>
			<Button variant="ghost" icon="i-lucide-rotate-ccw" onclick={startAgain}>{copy.startAgain}</Button>
			<p role="status">{news}</p>
		</div>

		<section aria-labelledby="try">
			<h2 id="try">{copy.tryHeading}</h2>
			<ul>
				{#each copy.steps as step (step.icon)}
					<li><span class={step.icon} aria-hidden="true"></span>{step.text}</li>
				{/each}
			</ul>
		</section>

		<section aria-labelledby="settings">
			<h2 id="settings">{copy.settings}</h2>
			<FormField label={copy.labelField}>
				{#snippet children({ fieldId })}
					<Input id={fieldId} bind:value={label} maxlength={LABEL_MAX_LENGTH} />
				{/snippet}
			</FormField>
			<Switch bind:checked={isSignedIn} label={copy.signedIn} />
			<Switch bind:checked={hasProvenAge} label={copy.provenAge} />
			<p class="lede">{copy.provenAgeNote}</p>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-6);
		max-width: 48rem;
	}

	p {
		margin: 0;
	}

	.lede {
		color: var(--color-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-3);
	}

	.actions p {
		flex-basis: 100%;
		min-height: 1.5em;
	}

	ul {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		gap: var(--spacing-3);
	}

	li span {
		flex-shrink: 0;
		margin-block-start: 0.25em;
		color: var(--color-primary);
	}
</style>
