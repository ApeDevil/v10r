<script lang="ts">
import Card from '#lib/components/composites/card/Card.svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import SelectableCard from '#lib/components/primitives/selectable-card/SelectableCard.svelte';

let { data } = $props();
const copy = $derived(data.copy);

let picked = $state<(typeof data.copy.parts)[number]['part']>('hardware');
const shown = $derived(copy.parts.find(({ part }) => part === picked) ?? copy.parts[0]);

const PART_ICONS = {
	hardware: 'i-lucide-circuit-board',
	firmware: 'i-lucide-cpu',
	software: 'i-lucide-globe',
};
const RULE_ICONS = {
	history: 'i-lucide-history',
	licence: 'i-lucide-file-check',
	person: 'i-lucide-user-check',
	strangers: 'i-lucide-message-square-off',
};
</script>

<ShowcaseLayout>
	<div class="page">
		<p class="lede">{copy.lede}</p>

		<section class="part" aria-labelledby="licence">
			<h2 id="licence">{copy.pick}</h2>
			<div class="choices" role="group" aria-labelledby="licence">
				{#each copy.parts as { part, name, example } (part)}
					<SelectableCard selected={part === shown.part} onclick={() => (picked = part)}>
						<span class="named"><span class="{PART_ICONS[part]} icon" aria-hidden="true"></span><strong>{name}</strong></span>
						<span class="example">{example}</span>
					</SelectableCard>
				{/each}
			</div>

			<div aria-live="polite" data-licence={shown.licence}>
				<Card>
					<div class="answer">
						<p class="licence"><span class="i-lucide-scale icon" aria-hidden="true"></span>{shown.licence}</p>
						<div>
							<h3>{copy.whyLabel}</h3>
							<p>{shown.why}</p>
						</div>
						<div class="sides">
							<div>
								<h3>{copy.mayLabel}</h3>
								<ul data-side="may">
									{#each shown.may as line (line)}
										<li><span class="i-lucide-check icon" aria-hidden="true"></span>{line}</li>
									{/each}
								</ul>
							</div>
							<div>
								<h3>{copy.mustLabel}</h3>
								<ul data-side="must">
									{#each shown.must as line (line)}
										<li><span class="i-lucide-arrow-right icon" aria-hidden="true"></span>{line}</li>
									{/each}
								</ul>
							</div>
						</div>
						<p class="quiet">{shown.note}</p>
						<p><a href={shown.officialText} rel="noopener">{copy.officialTextLabel}: {shown.licence}</a></p>
					</div>
				</Card>
			</div>
			<p class="quiet">{copy.notLegalAdvice}</p>
		</section>

		<section class="part" aria-labelledby="rules">
			<h2 id="rules">{copy.rulesHeading}</h2>
			<ul class="rules">
				{#each copy.rules as { id, name, text } (id)}
					<li>
						<span class="{RULE_ICONS[id]} icon" aria-hidden="true"></span>
						<div>
							<h3>{name}</h3>
							<p>{text}</p>
						</div>
					</li>
				{/each}
			</ul>
			<p class="quiet">{copy.status}</p>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	.part,
	.answer {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-8);
	}

	.lede,
	.quiet,
	.example {
		color: var(--color-muted);
	}

	.choices,
	.sides,
	.rules {
		display: grid;
		gap: var(--spacing-4);
	}

	.choices {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
		gap: var(--spacing-3);
	}

	.sides,
	.rules {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
	}

	.named,
	.licence,
	li {
		display: flex;
		gap: var(--spacing-2);
	}

	.named,
	.licence {
		align-items: center;
	}

	.licence {
		font-size: var(--text-fluid-xl);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	ul {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	h3,
	p {
		margin: 0;
	}

	.icon {
		flex: none;
		margin-block-start: 0.15em;
		font-size: 1.25em;
		color: var(--color-primary);
	}

	[data-side='may'] .icon {
		color: var(--color-success-fg);
	}

	a {
		color: var(--color-primary);
		overflow-wrap: anywhere;
	}
</style>
