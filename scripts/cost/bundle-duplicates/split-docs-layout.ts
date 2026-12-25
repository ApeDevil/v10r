import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const MANIFEST = '/src/lib/server/docs/manifest.ts';
const MARKDOWN_URLS = '/src/lib/server/docs/markdown-urls.ts';
const TEXT = '\0docs-text';
const TEXT_REEXPORT = "export { getRawMarkdown } from 'virtual:docs-text';";
export const FUNCTION_ASKED_FOR_TEXT = 'split-docs-layout: a function was asked for Markdown that a file should answer';

/** The lines `buildEntry` reads: frontmatter, the first `# ` heading and the first paragraph. */
export function documentHead(raw: string): string {
	const lines = raw.replace(/\r\n/g, '\n').split('\n');
	const fenceEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
	const body = lines.slice(fenceEnd + 1);
	const isProse = (line: string) => line.trim() !== '' && !/^\s*(?:#|---)/.test(line);
	const start = body.findIndex(isProse);
	const length = start === -1 ? 0 : body.slice(start).findIndex((line) => line.trim() === '');
	const paragraph = start === -1 ? [] : body.slice(start, length === -1 ? undefined : start + length);
	const heading = body.find((line) => /^#\s+.+$/.test(line.trim())) ?? '';
	return [...lines.slice(0, fenceEnd + 1), heading, '', ...paragraph].join('\n');
}

export function replaceOnce(source: string, pattern: RegExp, replacement: string): string {
	if (source.match(new RegExp(pattern.source, `${pattern.flags}g`))?.length !== 1)
		throw new Error(`split-docs-layout: ${pattern} no longer matches exactly once; update the trial to the module`);
	return source.replace(pattern, () => replacement);
}

const GLOB = /const rawModules = (import\.meta\.glob\([\s\S]*?\}\)) as Record<string, string>;/;
const RAW_READER = /export function getRawMarkdown\([\s\S]*?\n\}/;
const BODY_READER = /export function markdownBodyFor\([\s\S]*?\n\}/;

export function headManifest(source: string, heads: Readonly<Record<string, string>>): string {
	const withHeads = replaceOnce(source, GLOB, `const rawModules: Record<string, string> = ${JSON.stringify(heads)};`);
	return replaceOnce(withHeads, RAW_READER, TEXT_REEXPORT);
}

export function textModule(manifest: string): string {
	const glob = GLOB.exec(manifest)?.[1];
	if (!glob) throw new Error('split-docs-layout: manifest.ts declares no document glob');
	return `const documents = ${glob};\nexport const getRawMarkdown = (path) => documents['/' + path] ?? null;`;
}

/** The build still writes every `.md` file through the hook; a function has no text to answer with, and says so. */
export function buildTimeBodies(source: string): string {
	const withoutText = replaceOnce(
		source,
		/import \{ getEntry, getRawMarkdown \} from '\.\/manifest';/,
		["import { building } from '$app/env';", "import { getEntry } from './manifest';"].join('\n'),
	);
	return replaceOnce(
		withoutText,
		BODY_READER,
		`export function markdownBodyFor(target: MarkdownTarget): string | null {
	if (!building) throw new Error(${JSON.stringify(FUNCTION_ASKED_FOR_TEXT)});
	return process.getBuiltinModule('node:fs').readFileSync(target.sourcePath, 'utf-8');
}`,
	);
}

/** The docs corpus as two modules: its index for the shared hook, its text only where a route reads it. */
export function splitDocsLayout(root = process.cwd()): Plugin {
	const read = (path: string) => readFileSync(join(root, path), 'utf-8');
	return {
		name: 'split-docs-layout',
		enforce: 'pre',
		resolveId: (id) => (id === 'virtual:docs-text' ? { id: TEXT, moduleSideEffects: false } : undefined),
		load(id) {
			if (id === TEXT) return { code: textModule(read(MANIFEST)), moduleSideEffects: false };
			if (id.endsWith(MANIFEST)) {
				const documents = globSync('docs/**/*.md', { cwd: root }).sort();
				const heads = Object.fromEntries(documents.map((path) => [`/${path}`, documentHead(read(path))]));
				return headManifest(read(MANIFEST), heads);
			}
			if (id.endsWith(MARKDOWN_URLS)) return buildTimeBodies(read(MARKDOWN_URLS));
		},
	};
}
