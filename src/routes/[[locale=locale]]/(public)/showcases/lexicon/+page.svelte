<script lang="ts">
import Card from '#lib/components/composites/card/Card.svelte';
import FormField from '#lib/components/composites/form-field/FormField.svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import Input from '#lib/components/primitives/input/Input.svelte';
import Select from '#lib/components/primitives/select/Select.svelte';
import LexiconReading from '#lib/components/showcases/lexicon/LexiconReading.svelte';
import { localizeHref } from '#lib/i18n/index.ts';
import type { LexiconReader } from '#lib/showcases/lexicon/lexicon-reader.ts';
import lexiconUrl from '#patterns/lexicon.json?url';
import type { Lexicon } from '#patterns/lexicon.ts';
import { getShowcaseCard } from '../showcases';

let { data } = $props();

const card = getShowcaseCard('/showcases/lexicon');
const lexicon = $derived(data.lexicon);
const copy = $derived(lexicon.copy);

let request = $state('');
let context = $state('');
let reader = $state<LexiconReader | null>(null);
let loaded = $state<Record<string, string>>({});
let failed = $state(false);
let loading: Promise<void> | null = null;

function prepare() {
	loading ??= Promise.all([
		import('#lib/showcases/lexicon/lexicon-reader.ts'),
		fetch(lexiconUrl).then((response) => {
			if (!response.ok) throw new Error(`${response.status}`);
			return response.json() as Promise<Lexicon>;
		}),
	]).then(
		([module, lexiconFile]) => {
			loaded = module.conceptNames(lexicon.registry);
			reader = module.lexiconReader(lexiconFile, lexicon.registry);
		},
		() => {
			failed = true;
		},
	);
}

function show(example: string) {
	request = example;
}

$effect(() => {
	if (request.trim() !== '') prepare();
});

const contextOptions = $derived([{ value: '', label: copy.context_none }, ...lexicon.contexts]);
const reading = $derived(reader && request.trim() !== '' ? reader(request, context ? [context] : []) : null);
</script>

<ShowcaseLayout {card}>
	<div class="page">
		<p class="lede">{copy.lede}</p>

		<Card>
			<div class="playground">
				<div class="fields">
					<FormField label={copy.field_label} id="lexicon-request" description={copy.field_hint}>
						{#snippet children({ fieldId, describedBy })}
							<Input
								id={fieldId}
								type="text"
								bind:value={request}
								aria-describedby={describedBy}
								maxlength={lexicon.maxInputChars}
								autocomplete="off"
								spellcheck="false"
								placeholder={copy.field_placeholder}
								onfocus={prepare}
							/>
						{/snippet}
					</FormField>
					<FormField label={copy.context_label} id="lexicon-context" description={copy.context_hint}>
						{#snippet children({ fieldId })}
							<Select id={fieldId} options={contextOptions} bind:value={context} onchange={prepare} />
						{/snippet}
					</FormField>
				</div>

				<div class="try">
					<span class="try-heading">{copy.try_heading}</span>
					{#each lexicon.examples as example}
						<Button variant="outline" size="sm" onclick={() => show(example.request)}>
							{example.request}
						</Button>
					{/each}
				</div>

				<div class="live" aria-live="polite">
					{#if failed}
						<p class="notice">{copy.load_failed}</p>
					{:else if request.trim() !== '' && !reading}
						<p class="notice">{copy.loading}</p>
					{:else if reading}
						<LexiconReading {request} {reading} {copy} names={{ ...lexicon.names, ...loaded }} />
					{/if}
				</div>
			</div>
		</Card>

		<section class="legend" aria-labelledby="lexicon-legend">
			<h2 id="lexicon-legend">{copy.legend_heading}</h2>
			<ul>
				<li><span class="sample" aria-hidden="true"></span>{copy.legend_names}</li>
				<li><span class="sample near" aria-hidden="true"></span>{copy.legend_near}</li>
				<li><span class="sample negated" aria-hidden="true"></span>{copy.legend_negated}</li>
			</ul>
			<p>
				{copy.legend_not_ontology}
				<a href={localizeHref('/ontology')}>{copy.legend_atlas}</a>
			</p>
		</section>

		<section class="examples" aria-labelledby="lexicon-examples">
			<h2 id="lexicon-examples">{copy.examples_heading}</h2>
			<p class="intro">{copy.examples_intro}</p>
			{#each lexicon.examples as example}
				<Card>
					{#snippet header()}
						<h3 class="example-request">“{example.request}”</h3>
						<p class="example-note">{example.note}</p>
					{/snippet}
					<LexiconReading request={example.request} reading={example.reading} {copy} names={lexicon.names} />
				</Card>
			{/each}
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	.playground,
	.examples {
		display: grid;
		gap: var(--spacing-6);
	}

	.lede,
	.intro,
	.example-note,
	.notice {
		color: var(--color-muted);
	}

	.fields {
		display: grid;
		gap: var(--spacing-4);
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
	}

	.try {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.try-heading {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.legend ul {
		display: grid;
		gap: var(--spacing-2);
		padding: 0;
		list-style: none;
	}

	.legend li {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
	}

	.sample {
		flex: none;
		inline-size: 2.5rem;
		border-block-start: 2px solid var(--color-primary);
	}

	.sample.near {
		border-block-start-style: dashed;
		border-color: var(--color-muted);
	}

	.sample.negated {
		border-color: var(--color-error);
	}

	.legend a {
		color: var(--color-fg);
		text-decoration: underline;
	}

	.example-request {
		font-size: var(--text-fluid-lg);
		overflow-wrap: anywhere;
	}
</style>
