<script lang="ts">
import { PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Button, Input } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import plates from '../showcases/showcase-plates.svg?no-inline';

let { data } = $props();

const toast = getToast();
const copy = $derived(data.copy);
</script>

{#snippet heading(step: { step: string; title: string; body: string }, id: string)}
	<div class="words">
		<p class="count">{step.step}</p>
		<h2 {id}>{step.title}</h2>
		<p>{step.body}</p>
	</div>
{/snippet}

{#snippet saveForm(id: string, answer?: () => void)}
	<form
		class="panel"
		onsubmit={(event) => {
			event.preventDefault();
			answer?.();
		}}
	>
		<label for={id}>{copy.form.label}</label>
		<div class="field">
			<Input {id} value={copy.form.value} autocomplete="off" />
			<Button type="submit">{copy.form.save}</Button>
		</div>
		<p class="aside">{copy.form.note}</p>
	</form>
{/snippet}

<PageContainer class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.lead}
		breadcrumbs={[{ label: copy.home, href: '/' }, { label: copy.title }]}
	/>

	<ol class="steps">
		<li>
			{@render heading(copy.problem, 'problem')}
			{@render saveForm('tour-without')}
		</li>
		<li>
			{@render heading(copy.live, 'live')}
			{@render saveForm('tour-with', () => toast.success(copy.live.message))}
		</li>
		<li>
			{@render heading(copy.card, 'card')}
			<article class="panel">
				<svg viewBox="0 0 200 88" aria-hidden="true"><use href="{plates}#shell" /></svg>
				<h3>{copy.card.name}</h3>
				<p>{copy.card.what}</p>
				<p><strong>{copy.card.useLabel}:</strong> {copy.card.use}</p>
				<p><strong>{copy.card.avoidLabel}:</strong> {copy.card.avoid}</p>
				<a class="focus-ring" href={localizeHref('/docs/pattern-library/toasts')}>{copy.card.open}</a>
			</article>
		</li>
		<li>
			{@render heading(copy.agent, 'agent')}
			<div class="panel">
				<blockquote>{copy.agent.prompt}</blockquote>
				<ul>
					{#each copy.agent.does as line (line)}
						<li><span class="i-lucide-check" aria-hidden="true"></span>{line}</li>
					{/each}
				</ul>
			</div>
		</li>
		<li>
			{@render heading(copy.proof, 'proof')}
			<div class="panel">
				<p>{copy.proof.claim}</p>
				<p class="verdict" class:passed={data.checkPassed}>
					<span class={data.checkPassed ? 'i-lucide-check' : 'i-lucide-x'} aria-hidden="true"></span>
					{data.checkPassed ? copy.proof.passed : copy.proof.open}
				</p>
				<p class="aside">{copy.proof.adapt}</p>
			</div>
		</li>
	</ol>

	<section class="end" aria-labelledby="known">
		<h2 id="known">{copy.end.title}</h2>
		<dl>
			{#each copy.end.answers as entry (entry.question)}
				<div>
					<dt>{entry.question}</dt>
					<dd>{entry.answer}</dd>
				</div>
			{/each}
		</dl>
		<div class="onward">
			<Button href={localizeHref('/docs/pattern-library')} variant="primary" icon="i-lucide-search">{copy.end.browse}</Button>
			<Button href={localizeHref('/use-with-your-agent')} variant="outline" icon="i-lucide-bot">{copy.end.agent}</Button>
			<Button href={localizeHref('/showcases')} variant="outline" icon="i-lucide-play">{copy.end.showcases}</Button>
		</div>
	</section>
</PageContainer>

<style>
	.steps {
		display: grid;
		gap: var(--spacing-8);
		margin: var(--spacing-7) 0 0;
		padding: 0;
		list-style: none;
	}

	.steps > li {
		display: grid;
		gap: var(--spacing-5);
		align-items: center;
	}

	@media (min-width: 768px) {
		.steps > li {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: var(--spacing-7);
		}
	}

	h2 {
		margin: 0 0 var(--spacing-3);
		font-size: var(--text-h2);
		font-weight: 600;
		scroll-margin-top: 5rem;
	}

	h3 {
		margin: 0;
		font-size: var(--text-h3);
		font-weight: 600;
	}

	p {
		margin: 0;
		line-height: 1.5;
	}

	.count {
		margin-bottom: var(--spacing-1);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.panel {
		display: grid;
		gap: var(--spacing-3);
		padding: var(--spacing-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
	}

	.panel svg {
		width: 100%;
		max-height: 10rem;
	}

	.panel a {
		width: fit-content;
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}

	.field {
		display: flex;
		gap: var(--spacing-3);
	}

	.aside {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	blockquote {
		margin: 0;
		padding: var(--spacing-3) var(--spacing-4);
		border-radius: var(--radius-md);
		background: var(--color-fg-alpha);
		line-height: 1.5;
	}

	.panel ul {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.panel ul li {
		display: grid;
		grid-template-columns: 1.25rem 1fr;
		gap: var(--spacing-3);
		line-height: 1.5;
	}

	.panel ul span {
		width: 1.25rem;
		height: 1.25rem;
		margin-top: 0.15em;
	}

	.verdict {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		font-weight: 600;
	}

	.verdict.passed span {
		color: var(--color-success);
	}

	.end {
		margin-block: var(--spacing-8);
		padding-top: var(--spacing-6);
		border-top: 1px solid var(--color-border);
	}

	dl {
		display: grid;
		gap: var(--spacing-5);
		margin: var(--spacing-5) 0;
	}

	@media (min-width: 768px) {
		dl {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: var(--spacing-1) 0 0;
		line-height: 1.5;
	}

	.onward {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
	}
</style>
