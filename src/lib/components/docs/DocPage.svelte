<script lang="ts">
import type { Snippet } from 'svelte';
import { BackLink, MarkdownProse, NavSection, PageHeader, SectionList } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { DOCS_LANG } from '#lib/docs/language.ts';
import type { DocEntry } from '#lib/docs/types.ts';
import { attachReadAloud } from '#lib/read-aloud/attach.ts';
import { DOCUMENT_TARGETS } from '#lib/read-aloud/prose.ts';
import type { TocEntry } from '#lib/server/blog/types.ts';
import EnglishNote from './EnglishNote.svelte';

interface Breadcrumb {
	label: string;
	href?: string;
}

interface Props {
	// Root docs (ROOT_DOCS) have no manifest entry — they pass title/description
	// only, plus an explicit markdownHref, since their .md URL has no section.
	entry: Pick<DocEntry, 'title' | 'description'> & Partial<Pick<DocEntry, 'section' | 'slug'>>;
	html: string;
	toc: TocEntry[];
	breadcrumbs: Breadcrumb[];
	backHref: string;
	backLabel: string;
	/** Overrides the `/docs/<section>/<slug>.md` default alternate link. */
	markdownHref?: string;
	/** The language the document is written in; the documentation's own by default. */
	lang?: string;
	/** The language of the title and description, where they are not in the document's (a tutorial's card). */
	headLang?: string;
	/** The control that reads the whole page, drawn by the pipeline when the document has enough to read. */
	wholeReading?: string;
	/** The words on the closed lid over the document; without them the document stands open. */
	foldedAs?: string;
	/** What the reader sees between the title and the document. */
	children?: Snippet;
}

let {
	entry,
	html,
	toc,
	breadcrumbs,
	backHref,
	backLabel,
	markdownHref,
	lang = DOCS_LANG,
	headLang,
	wholeReading,
	foldedAs,
	children,
}: Props = $props();

// The whole reading, in the header, starts at the title block and runs through the text: these are
// its two targets. One root holds it and the sections' controls, so one narration serves them all.
const [readingHead, readingBody] = DOCUMENT_TARGETS;
let reading = $state<HTMLElement>();
$effect(() => {
	if (reading && (wholeReading || html.includes('data-read-aloud='))) return attachReadAloud(reading);
});

const mdHref = $derived(
	markdownHref ?? (entry.section && entry.slug ? `/docs/${entry.section}/${entry.slug}.md` : null),
);

const sideSections = $derived(
	toc.filter((t) => t.depth === 2 || t.depth === 3).map((t) => ({ id: t.id, label: t.text, nested: t.depth === 3 })),
);

// Mobile chip bar carries top-level headings only — h3s would overflow it into noise.
const chipSections = $derived(toc.filter((t) => t.depth === 2).map((t) => ({ id: t.id, label: t.text })));
</script>

<svelte:head>
	<meta name="description" content={entry.description} />
	{#if mdHref}
		<link rel="alternate" type="text/markdown" href={mdHref} />
	{/if}
</svelte:head>

{#snippet listen()}
	{#if wholeReading}<div class="read-aloud-whole" {lang}>{@html wholeReading}</div>{/if}
{/snippet}

{#snippet documentBody()}
	{#if chipSections.length > 0}
		<div class="toc-mobile">
			<NavSection sections={chipSections} ariaLabel="On this page" />
		</div>
	{/if}

	<div class="leaf-layout">
		<MarkdownProse {html} {lang} id={readingBody} narrate={false} />

		{#if sideSections.length > 0}
			<SectionList sections={sideSections} heading="On this page" />
		{/if}
	</div>
{/snippet}

<PageContainer width="wide">
	<div class="doc-reading" bind:this={reading}>
	<div id={readingHead} lang={headLang ?? lang}>
		<PageHeader title={entry.title} description={entry.description} {breadcrumbs}>
			{#if !foldedAs}{@render listen()}{/if}
		</PageHeader>
	</div>

	{#if lang === DOCS_LANG}<EnglishNote />{/if}
	{@render children?.()}

	{#if foldedAs}
		<details class="record">
			<summary>
				<span class="i-lucide-chevron-right chevron" aria-hidden="true"></span>
				{foldedAs}
			</summary>
			{@render listen()}
			{@render documentBody()}
		</details>
	{:else}
		{@render documentBody()}
	{/if}
	</div>

	<BackLink href={backHref} label={backLabel} />
</PageContainer>

<style>
	.leaf-layout {
		margin-bottom: var(--spacing-7);
	}

	.record {
		margin-bottom: var(--spacing-7);
		border-block: 1px solid var(--color-border);
	}

	summary {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 2.75rem;
		padding: var(--spacing-3) 0;
		font-weight: 600;
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.chevron {
		flex-shrink: 0;
		color: var(--color-muted);
		transition: transform var(--duration-fast);
	}

	.record > .read-aloud-whole {
		justify-content: flex-start;
		margin-bottom: var(--spacing-4);
	}

	.record[open] .chevron {
		transform: rotate(90deg);
	}

	/* Mobile: the sticky NavSection chip bar replaces the old <details> accordion —
	   it stays reachable while scrolling and marks the heading currently in view. */
	.toc-mobile {
		margin-bottom: var(--spacing-6);
	}

	@media (max-width: 899.98px) {
		.leaf-layout > :global(.section-list) {
			display: none;
		}
	}

	@media (min-width: 900px) {
		.toc-mobile {
			display: none;
		}
	}
</style>
