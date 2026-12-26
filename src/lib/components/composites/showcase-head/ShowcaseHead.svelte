<script lang="ts">
import { PageHeader } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { page } from '$app/state';

let { compact = false }: { compact?: boolean } = $props();

const toast = getToast();
const head = $derived(page.data.showcaseHead);

let docsOpen = $state(false);
let docsMenu = $state<HTMLElement>();

function closeDocsOutside(event: Event) {
	if (docsOpen && !docsMenu?.contains(event.target as Node)) docsOpen = false;
}

function closeDocsOnEscape(event: KeyboardEvent) {
	if (event.key !== 'Escape' || !docsOpen) return;
	docsOpen = false;
	docsMenu?.querySelector('button')?.focus();
}

const patternPath = (id: string) => `/docs/pattern-library/${id}`;

async function copyPrompt(pattern: { id: string; title: string }) {
	const url = `${page.url.origin}${patternPath(pattern.id)}.md`;
	try {
		await navigator.clipboard.writeText(m.showcase_head_prompt({ ...pattern, url }));
		toast.success(m.showcase_head_copied());
	} catch {
		toast.warning(m.showcase_head_copy_failed());
	}
}
</script>

<svelte:window onclick={closeDocsOutside} onfocusin={closeDocsOutside} onkeydown={closeDocsOnEscape} />

{#if head}
	{@const { pattern, docs } = head}
	<PageHeader title={head.title} breadcrumbs={head.breadcrumbs} {compact}>
		{#if pattern}
			<Button
				href={localizeHref(patternPath(pattern.id))}
				variant="primary"
				size="sm"
				icon="i-lucide-copy"
				title={pattern.title}
				onclick={() => void copyPrompt(pattern)}
			>
				{m.showcase_head_pattern()}
			</Button>
		{/if}
		{#if docs.length === 1}
			<Button href={localizeHref(docs[0].href)} variant="ghost" size="sm" icon="i-lucide-book-open">
				{m.showcase_docs_button()}: {docs[0].label}
			</Button>
		{:else if docs.length > 1}
			<div class="docs-menu" bind:this={docsMenu}>
				<Button
					variant="ghost"
					size="sm"
					icon="i-lucide-book-open"
					aria-expanded={docsOpen}
					onclick={() => (docsOpen = !docsOpen)}
				>
					{m.showcase_docs_button()}
					<span class="i-lucide-chevron-down" aria-hidden="true"></span>
				</Button>
				<ul hidden={!docsOpen}>
					{#each docs as { href, label } (href)}
						<li><a href={localizeHref(href)} onclick={() => (docsOpen = false)}>{label}</a></li>
					{/each}
				</ul>
			</div>
		{/if}

		{#snippet details()}
			<dl>
				<div>
					<dt>{m.showcase_head_see()}</dt>
					<dd>{head.see}</dd>
				</div>
				<div>
					<dt>{m.showcase_head_use()}</dt>
					<dd>{head.use}</dd>
				</div>
				<div>
					<dt>{m.showcase_head_first()}</dt>
					<dd>{head.first}</dd>
				</div>
			</dl>
		{/snippet}
	</PageHeader>
{/if}

<style>
	.docs-menu {
		position: relative;
	}

	.docs-menu ul {
		position: absolute;
		inset-block-start: 100%;
		inset-inline-end: 0;
		z-index: var(--z-dropdown);
		min-width: 100%;
		width: max-content;
		max-width: min(20rem, 80vw);
		margin: var(--spacing-1) 0 0;
		padding: var(--spacing-1);
		list-style: none;
		background: var(--surface-2);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	.docs-menu li a {
		display: block;
		padding: var(--spacing-2) var(--spacing-3);
		border-radius: var(--radius-sm);
		font-size: var(--text-fluid-sm);
		line-height: 1.4;
		color: var(--color-fg);
		text-decoration: none;
	}

	.docs-menu li a:hover,
	.docs-menu li a:focus-visible {
		background: var(--surface-3);
	}

	dl {
		display: grid;
		gap: var(--spacing-3) var(--spacing-6);
		margin: var(--spacing-4) 0 0;
		max-width: 72rem;
	}

	dt {
		font-size: var(--text-fluid-sm);
		font-weight: 600;
		color: var(--color-fg);
	}

	dd {
		margin: var(--spacing-1) 0 0;
		font-size: var(--text-fluid-base);
		line-height: 1.5;
		color: var(--color-muted);
	}

	@media (min-width: 768px) {
		dl {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (max-width: 640px) {
		.docs-menu ul {
			position: static;
			max-width: 100%;
		}
	}
</style>
