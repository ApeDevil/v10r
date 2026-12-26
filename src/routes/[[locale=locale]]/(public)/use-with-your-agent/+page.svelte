<script lang="ts">
import { CopyBlock, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';

let { data } = $props();

const copy = $derived(data.copy);
let chosen = $state('claude-code');
const tool = $derived(copy.tools.find((entry) => entry.id === chosen) ?? copy.tools[0]);
</script>

<PageContainer class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.lead}
		breadcrumbs={[{ label: copy.home, href: '/' }, { label: copy.title }]}
	/>

	<section aria-labelledby="connect">
		<h2 id="connect">{copy.connectTitle}</h2>
		<div class="tools" role="group" aria-label={copy.connectTools}>
			{#each copy.tools as entry (entry.id)}
				<Button
					variant={entry.id === tool.id ? 'default' : 'outline'}
					aria-pressed={entry.id === tool.id}
					onclick={() => (chosen = entry.id)}>{entry.name}</Button
				>
			{/each}
		</div>
		<p>{tool.note}</p>
		<CopyBlock text={tool.text} copyLabel={copy.copy} copiedLabel={copy.copied} code />
	</section>

	<section aria-labelledby="ask">
		<h2 id="ask">{copy.askTitle}</h2>
		<p>{copy.askLead}</p>
		<ul>
			{#each copy.prompts as prompt (prompt)}
				<li><CopyBlock text={prompt} copyLabel={copy.copy} copiedLabel={copy.copied} /></li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="answer">
		<h2 id="answer">{copy.answerTitle}</h2>
		<p>{copy.answerLead}</p>
		<pre class="answer" lang="en">{data.answer}</pre>
	</section>

	<nav class="onward" aria-label={copy.title}>
		<Button href={localizeHref('/docs/pattern-library')} variant="outline" icon="i-lucide-search">{copy.browse}</Button>
		<a class="focus-ring" href="{localizeHref('/showcases/mcp')}#connect">{copy.details}</a>
	</nav>
</PageContainer>

<style>
	section {
		margin-top: var(--spacing-7);
	}

	h2 {
		margin: 0 0 var(--spacing-3);
		font-size: var(--text-h2);
		font-weight: 600;
		scroll-margin-top: 5rem;
	}

	p {
		max-width: 42rem;
		margin: 0 0 var(--spacing-4);
		line-height: 1.5;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-4);
	}

	ul {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.answer {
		margin: 0;
		padding: var(--spacing-4);
		border-left: 3px solid var(--color-primary);
		background: var(--color-subtle);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-fluid-sm);
		line-height: 1.5;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.onward {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-4);
		margin-block: var(--spacing-7);
	}

	.onward > a {
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}
</style>
