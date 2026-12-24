import rehypeShikiFromHighlighter from '@shikijs/rehype/core';
import type { Element, Root as HastRoot } from 'hast';
import { toString as hastToString } from 'hast-util-to-string';
import rehypeSanitize from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import remarkDirective from 'remark-directive';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { type Processor, unified } from 'unified';
import type { Node } from 'unist';
import { visit } from 'unist-util-visit';
import { remarkDirectiveHandlers } from '#lib/content-syntax/remark-adapter.ts';
import { isLocale } from '#lib/i18n/index.ts';
import { DOCUMENT_TARGETS } from '#lib/read-aloud/prose.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { wholeReadingHtml } from '#lib/server/narration/index.ts';
import { getHighlighter } from '#lib/server/shiki.ts';
import {
	type NarrationOptions,
	type NarrationReport,
	rehypeNarration,
	remarkNarrationOverrides,
} from './rehype-narration';
import { rehypeRewriteR2 } from './rehype-rewrite-r2';
import { blogSanitizeSchema, rehypeSanitizeStyles } from './sanitize-schema';
import type { EmbedDescriptor, TocEntry } from './types';

export interface RenderResult {
	html: string;
	embeds: EmbedDescriptor[];
	toc: TocEntry[];
	/** Each section's narration decision, when the render was asked for narration. */
	narration?: NarrationReport;
	/** The control that reads the whole document, for the page's header, when one is offered. */
	wholeReading?: string;
	/** `html` is only a notice that rendering failed: show it, never store or publish it. */
	failed?: true;
}

export interface RenderOptions {
	/** Offer Read aloud on the document's substantial sections, in the document's language. */
	narration?: NarrationOptions;
	/** Where a link of the document leads from the page that shows it. */
	resolveLink?: (href: string) => string;
}

function rehypeResolveLinks() {
	return (tree: HastRoot, file: { data: Record<string, unknown> }) => {
		const resolveLink = file.data.resolveLink as RenderOptions['resolveLink'];
		if (!resolveLink) return;
		visit(tree, 'element', ({ tagName, properties }: Element) => {
			if (tagName === 'a' && typeof properties.href === 'string') properties.href = resolveLink(properties.href);
		});
	};
}

function rehypeToc() {
	return (tree: HastRoot, file: { data: Record<string, unknown> }) => {
		const toc: TocEntry[] = [];

		visit(tree, 'element', (node: Element) => {
			const match = /^h([1-6])$/.exec(node.tagName);
			if (!match) return;

			const depth = Number.parseInt(match[1], 10);
			const id = (node.properties?.id as string) ?? '';
			const text = hastToString(node);

			if (id && text) {
				toc.push({ depth, id, text });
			}
		});

		file.data.toc = toc;
	};
}

// unified chain loses generic precision after many .use() calls
type BlogProcessor = Processor<Node, Node, Node, Node, string>;
let processorPromise: Promise<BlogProcessor> | null = null;

async function buildProcessor(): Promise<BlogProcessor> {
	const highlighter = await getHighlighter();

	return (
		unified()
			.use(remarkParse)
			.use(remarkGfm)
			.use(remarkFrontmatter, ['yaml'])
			.use(remarkDirective)
			.use(remarkDirectiveHandlers)
			.use(remarkNarrationOverrides)
			.use(remarkRehype, { allowDangerousHtml: true })
			.use(rehypeSlug)
			.use(rehypeToc)
			.use(rehypeShikiFromHighlighter, highlighter, {
				themes: { light: 'github-light', dark: 'github-dark' },
			})
			.use(rehypeRewriteR2)
			.use(rehypeResolveLinks)
			.use(rehypeSanitize, blogSanitizeSchema)
			.use(rehypeSanitizeStyles)
			.use(rehypeNarration)
			// Raw nodes reach this point only from rehypeNarration, its own controls: sanitizing drops
			// every raw node of the author's (rehype-narration.test.ts holds that).
			.use(rehypeStringify, { allowDangerousHtml: true }) as unknown as BlogProcessor
	);
}

/** The render options for a post written in `locale`: narration in that language, none for an unknown one. */
export function narrationFor(locale: string): RenderOptions {
	return isLocale(locale) ? { narration: { lang: locale } } : {};
}

function getProcessor(): Promise<BlogProcessor> {
	if (!processorPromise) {
		processorPromise = buildProcessor();
		processorPromise.catch(() => {
			processorPromise = null;
		});
	}
	return processorPromise;
}

export async function renderBlogPost(markdown: string, options: RenderOptions = {}): Promise<RenderResult> {
	try {
		const processor = await getProcessor();
		const result = await processor.process({
			value: markdown,
			data: { narrationOptions: options.narration, resolveLink: options.resolveLink },
		});

		const narration = result.data.narration as NarrationReport | undefined;
		return {
			html: String(result),
			embeds: (result.data.embeds as EmbedDescriptor[]) ?? [],
			toc: (result.data.toc as TocEntry[]) ?? [],
			narration,
			wholeReading: narration?.whole?.offered
				? wholeReadingHtml({ targets: DOCUMENT_TARGETS, mode: 'document' })
				: undefined,
		};
	} catch (error) {
		console.warn('[blog/pipeline] Render failed:', describeFailure(error));
		return {
			html: '<p class="render-error">Failed to render content.</p>',
			embeds: [],
			toc: [],
			failed: true,
		};
	}
}
