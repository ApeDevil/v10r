import type { DocEntry, DocsManifest } from '#lib/docs/types.ts';
import {
	GLYPH_MODEL_CLASS,
	glyphModelPaths,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
	PUBLICATION_INDEX_PATH,
	publicationPaths,
} from '#lib/experiences/product-browser-publication-paths.ts';
import { slugify } from './doc-filter';
import { markdownHrefFor, ROOT_DOCS } from './markdown-urls';

/**
 * The map for agents (llmstxt.org): `/llms.txt` says on one screen what this is, which rules hold and
 * how to connect, and links one file per area under `/llms/`. Both are built from the published
 * manifest alone, so they cannot drift from the docs and never name a document without a page.
 * The origin is always production, because the file maps canonical addresses.
 */
export const PROD_ORIGIN = 'https://www.v10r.dev';

/** The size `/llms.txt` stays under, so that an agent reads it whole. */
export const LLMS_TXT_MAX_CHARS = 10_000;

const AGENT_INSTRUCTIONS = [
	'- **Svelte 5 runes, not Svelte 4.** `$state`/`$derived`/`$props`/`$effect`. Never `export let`, never `$:` reactive statements, never `svelte/store` in new code.',
	'- **Component-first.** Never a raw `<button>`, `<input>`, `<select>` or `<textarea>` when a `#lib/components/` component exists.',
	'- **Valibot, not Zod.** Validation is Valibot v1 + Superforms throughout.',
	// The example is deliberately `bg-<token>/10`, not a real token: the opacity-guard
	// gate scans src/ for the real pattern and would flag its own warning text.
	'- **UnoCSS + design tokens, not raw colors.** No hex/rgb/named colors, and no opacity modifiers on token-backed utilities (`bg-<token>/10` silently renders at full opacity).',
	'- **Drizzle push-only.** `drizzle-kit push`; there is no migrations folder and no backward-compat requirement.',
	'- **Better Auth**, session-based — not NextAuth, Lucia or Auth.js.',
	'- The `validate_snippet` MCP tool checks a snippet against these rules mechanically; loop on it until clean.',
] as const;

interface LlmsArea {
	readonly id: string;
	readonly title: string;
	readonly summary: string;
	readonly lines: readonly string[];
}

function linkLine(origin: string, href: string, title: string, description: string): string {
	return `- [${title}](${origin}${href}): ${description.replace(/\s+/g, ' ').trim()}`;
}

function documentLines(origin: string, entries: readonly DocEntry[]): string[] {
	return entries.map((entry) => linkLine(origin, markdownHrefFor(entry), entry.title, entry.description));
}

function groupedLines(origin: string, entries: readonly DocEntry[], groupOf: (entry: DocEntry) => string): string[] {
	return Object.entries(Object.groupBy(entries, groupOf)).flatMap(([group, documents = []], index) => [
		...(index > 0 ? [''] : []),
		`## ${group}`,
		'',
		...documentLines(origin, documents),
	]);
}

function patternAreas(manifest: DocsManifest, origin: string): LlmsArea[] {
	return Object.entries(Object.groupBy(manifest['pattern-library'], (entry) => entry.group ?? 'General')).map(
		([title, records = []]) => ({
			id: slugify(title),
			title,
			summary: `${records.length} ${records.length === 1 ? 'pattern' : 'patterns'}.`,
			lines: documentLines(origin, records),
		}),
	);
}

function documentAreas(manifest: DocsManifest, origin: string): LlmsArea[] {
	return [
		{
			id: 'foundation',
			title: 'Foundation',
			summary: 'Why the project exists and the principles behind it.',
			lines: documentLines(origin, manifest.foundation),
		},
		{
			id: 'blueprint',
			title: 'Blueprint',
			summary: 'How each feature is wired together.',
			lines: groupedLines(origin, manifest.blueprint, (entry) => entry.group ?? 'general'),
		},
		{
			id: 'stack',
			title: 'Stack',
			summary: 'Every tool, why it was chosen and how it is used.',
			lines: groupedLines(origin, manifest.stack, (entry) => entry.layer ?? 'other'),
		},
	];
}

function productBrowserArea(origin: string): LlmsArea {
	return {
		id: 'heat-pump-product-browser',
		title: 'Heat pump product browser',
		summary: 'Six ways to read or show the product browser, from Markdown pages to one interactive 3D view.',
		lines: [
			linkLine(
				origin,
				publicationPaths('').markdown,
				'Heat pump product classes',
				'The entry: the top classes and their glyphs.',
			),
			linkLine(origin, PUBLICATION_INDEX_PATH, 'Index of every class', 'The whole hierarchy with each glyph picture.'),
			linkLine(
				origin,
				PACKAGE_BROWSER_PATHS.guide,
				'The whole browser as one interactive 3D view',
				'Open it in a chat preview with its compact launch (a few lines that load the published runtime under Subresource Integrity), or use the full document.',
			),
			linkLine(
				origin,
				PACKAGE_PATHS.document,
				'The whole browser in one document',
				'Every class with its original SVG glyph and links to move, turning in 3D where scripts run.',
			),
			linkLine(
				origin,
				PACKAGE_PATHS.description,
				'The whole browser as data',
				'Classes, moves, pictures with click regions and glTF models.',
			),
			linkLine(
				origin,
				glyphModelPaths(GLYPH_MODEL_CLASS).guide,
				'One original glyph as an interactive 3D model',
				'A self-contained HTML viewer (WebGL, turn and zoom) for a chat preview, and the same geometry as GLB, glTF and plain JSON.',
			),
		],
	};
}

export function llmsAreas(manifest: DocsManifest, origin: string = PROD_ORIGIN): LlmsArea[] {
	return [...patternAreas(manifest, origin), ...documentAreas(manifest, origin), productBrowserArea(origin)];
}

/** One area in full: every document in it with its Markdown address and one sentence. */
export function buildLlmsArea(area: LlmsArea, origin: string = PROD_ORIGIN): string {
	return [`# ${area.title}`, '', `> ${area.summary} Part of ${origin}/llms.txt.`, '', ...area.lines, ''].join('\n');
}

export function buildLlmsTxt(manifest: DocsManifest, origin: string = PROD_ORIGIN): string {
	const areaLine = (area: LlmsArea) => linkLine(origin, `/llms/${area.id}.txt`, area.title, area.summary);
	return [
		'# Velociraptor (v10r)',
		'',
		'> A library of tested patterns for SvelteKit 3 and Svelte 5. An AI agent reads a pattern and adapts it to a new project. Emulation, not cloning.',
		'',
		'Every documentation page is also raw Markdown: add `.md` to its address, or send `Accept: text/markdown`.',
		'',
		'## Instructions for LLM agents',
		'',
		...AGENT_INSTRUCTIONS,
		'',
		'## How to connect',
		'',
		linkLine(
			origin,
			'/use-with-your-agent',
			'Use it with your agent',
			'One command, then what to ask and what comes back.',
		),
		linkLine(
			origin,
			'/showcases/mcp#connect',
			'Connect the Pattern MCP',
			'Which way to connect (hosted, local container or offline package) and the commands.',
		),
		linkLine(
			origin,
			'/api/mcp/public',
			'Public MCP endpoint',
			'JSON-RPC 2.0 over HTTP POST with read-only pattern tools and no account.',
		),
		'',
		'## Pattern Library',
		'',
		'Each file lists the patterns of one area with a link and one sentence each.',
		'',
		...patternAreas(manifest, origin).map(areaLine),
		'',
		'## Documentation',
		'',
		...ROOT_DOCS.map((doc) => linkLine(origin, `/docs/${doc.slug}.md`, doc.title, doc.description)),
		...documentAreas(manifest, origin).map(areaLine),
		'',
		'## Heat pump product browser',
		'',
		linkLine(
			origin,
			publicationPaths('').markdown,
			'Heat pump product classes',
			'An example product hierarchy as Markdown pages with a picture of each class to show inline.',
		),
		areaLine(productBrowserArea(origin)),
		'',
		'## Optional',
		'',
		linkLine(origin, '/showcases', 'Showcases', 'Every pattern at work in a running page.'),
		linkLine(origin, '/foundation', 'Foundation', 'The five engineering disciplines, one line each.'),
		linkLine(origin, '/ontology', 'Ontology', 'How the patterns depend on and complete each other.'),
		linkLine(origin, '/code-garden', 'Code Garden', 'How the codebase keeps explaining itself as it grows.'),
		linkLine(
			origin,
			'/cost-efficiency',
			'Cost Efficiency',
			'The cost model, seven questions and the patterns behind them.',
		),
		linkLine(origin, '/scalability', 'Scalability', 'Choose an architecture by its demand.'),
		linkLine(origin, '/assurance', 'Assurance', 'How much evidence a change needs before release.'),
		linkLine(origin, '/workflows', 'Workflows', 'Step-by-step office work with an AI agent.'),
		linkLine(origin, '/studio', 'Studio', 'Tools for working out an architecture.'),
		linkLine(origin, '/trends', 'Trends', 'Dated forecasts and assessments of technology it may use one day.'),
		linkLine(origin, '/blog', 'Blog', 'Longer notes on the patterns above.'),
		'',
	].join('\n');
}
