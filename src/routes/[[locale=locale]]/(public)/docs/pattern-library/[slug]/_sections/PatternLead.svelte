<script lang="ts">
import { CopyBlock } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { TribeEntry } from '#lib/components/tribe/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { PATTERN_SEED_ACTIONS, PATTERN_SEED_TYPE } from '#lib/tribe/pattern-seed.ts';
import plates from '../../../../showcases/showcase-plates.svg?no-inline';

interface Link {
	id: string;
	title: string;
}

interface Props {
	id: string;
	plate: string;
	live: string | null;
	buildable: boolean;
	use: { when: string; avoid: string[]; services: string[]; buildsOn: Link[]; neededBy: Link[] };
	copy: Record<
		| 'seeLive'
		| 'when'
		| 'avoid'
		| 'useTitle'
		| 'useLead'
		| 'prompt'
		| 'connect'
		| 'needs'
		| 'neededBy'
		| 'services'
		| 'copy'
		| 'copied',
		string
	>;
}

let { id, plate, live, buildable, use, copy }: Props = $props();
</script>

{#snippet links(label: string, entries: Link[])}
	{#if entries.length > 0}
		<div>
			<dt>{label}</dt>
			<dd lang="en">
				{#each entries as entry, i (entry.id)}{i > 0 ? ', ' : ''}<a href={localizeHref(`/docs/pattern-library/${entry.id}`)}
						>{entry.title}</a
					>{/each}
			</dd>
		</div>
	{/if}
{/snippet}

<div class="lead">
	<div class="opening">
		<svg viewBox="0 0 200 88" aria-hidden="true"><use href="{plates}#{plate}" /></svg>
		<div class="ways-in">
			{#if live}<Button href={localizeHref(live)} variant="primary" icon="i-lucide-play">{copy.seeLive}</Button>{/if}
			<TribeEntry seed={{ type: PATTERN_SEED_TYPE, id }} actions={PATTERN_SEED_ACTIONS} />
		</div>
	</div>

	<dl>
		<div>
			<dt>{copy.when}</dt>
			<dd lang="en">{use.when}</dd>
		</div>
		{#if use.avoid.length > 0}
			<div>
				<dt>{copy.avoid}</dt>
				<dd lang="en">
					<ul>
						{#each use.avoid as reason (reason)}<li>{reason}</li>{/each}
					</ul>
				</dd>
			</div>
		{/if}
	</dl>

	{#if buildable}
		<section aria-labelledby="use-it">
			<h2 id="use-it">{copy.useTitle}</h2>
			<p>{copy.useLead} <a href={localizeHref('/use-with-your-agent')}>{copy.connect}</a></p>
			<CopyBlock text={copy.prompt} copyLabel={copy.copy} copiedLabel={copy.copied} />
		</section>
	{/if}

	<dl>
		{#if use.services.length > 0}
			<div>
				<dt>{copy.services}</dt>
				<dd lang="en">{use.services.join(', ')}</dd>
			</div>
		{/if}
		{@render links(copy.needs, use.buildsOn)}
		{@render links(copy.neededBy, use.neededBy)}
	</dl>
</div>

<style>
	.lead {
		display: grid;
		gap: var(--spacing-6);
		max-width: 56rem;
		margin-bottom: var(--spacing-7);
	}

	.opening {
		display: grid;
		gap: var(--spacing-5);
		align-items: center;
	}

	.ways-in {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-3);
	}

	@media (min-width: 640px) {
		.opening {
			grid-template-columns: 14rem minmax(0, 1fr);
		}
	}

	.opening > :global(svg) {
		width: 100%;
		max-width: 14rem;
	}

	.lead > section > :global(p),
	.lead :global(:is(dl, dd, ul)) {
		margin: 0;
		line-height: 1.5;
	}

	.lead :global(dl) {
		display: grid;
		gap: var(--spacing-4);
	}

	.lead :global(dt) {
		font-weight: 600;
	}

	.lead :global(ul) {
		padding-left: var(--spacing-5);
		list-style: disc;
	}

	.lead > section > :global(h2) {
		margin: 0 0 var(--spacing-2);
		font-size: var(--text-h2);
		font-weight: 600;
		scroll-margin-top: 5rem;
	}

	.lead > section > :global(p) {
		margin-bottom: var(--spacing-3);
	}

	.lead :global(a:not(.bg-primary)) {
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}
</style>
