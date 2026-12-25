import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deriveTitle, parseFrontmatter } from '../../../src/lib/server/docs/doc-filter.ts';
import { readFunctionBundles } from '../function-bundles.ts';
import { type Answers, differences, steady } from './compare-behavior.ts';
import { docsBytesIn, docsChunks, docsLines, repeatedContent } from './docs-text.ts';
import { buildTimeBodies, documentHead, headManifest, textModule } from './split-docs-layout.ts';

const LINE = 'A line of "documentation" with `code` that is long enough to recognise.';
const DOCUMENT = `# Title\n\n${LINE}\n\nshort\n`;
const lines = docsLines([DOCUMENT]);

describe('documentation text in a chunk', () => {
	it('is found however often the bundler escaped it', () => {
		const once = `var doc = ${JSON.stringify(DOCUMENT)};`;
		const twice = `var snapshot = ${JSON.stringify(JSON.stringify({ text: DOCUMENT }))};`;
		expect(docsBytesIn(once, lines)).toBe(LINE.length);
		expect(docsBytesIn(twice, lines)).toBe(LINE.length);
	});

	it('is counted once per copy, and not for text that only resembles a line', () => {
		expect(docsBytesIn(JSON.stringify([DOCUMENT, DOCUMENT].join('\n')), lines)).toBe(2 * LINE.length);
		expect(docsBytesIn(JSON.stringify(`${LINE} And more.`), lines)).toBe(0);
	});
});

describe('repeats between bundles', () => {
	let output: string;
	const chunk = JSON.stringify(`\n${LINE}\n`);

	beforeAll(() => {
		output = mkdtempSync(join(tmpdir(), 'bundle-duplicates-'));
		for (const [path, content] of Object.entries({
			'functions/a.func/.svelte-kit/output/server/chunks/docs.js': chunk,
			'functions/b.func/.svelte-kit/output/server/chunks/docs.js': chunk,
			'functions/b.func/.svelte-kit/output/server/chunks/own.js': 'export {};',
		})) {
			mkdirSync(dirname(join(output, path)), { recursive: true });
			writeFileSync(join(output, path), content);
		}
	});
	afterAll(() => rmSync(output, { recursive: true, force: true }));

	it('names every bundle that holds the same chunk', () => {
		const chunks = docsChunks(readFunctionBundles(output), lines);
		expect(chunks).toHaveLength(1);
		expect(chunks[0]).toMatchObject({ chunk: 'docs.js', docsBytes: LINE.length });
		expect(chunks[0].bundles.toSorted()).toEqual(['a.func', 'b.func']);
	});

	it('counts equal content once in the distinct bytes', () => {
		expect(repeatedContent(readFunctionBundles(output))).toEqual({
			storedBytes: 2 * chunk.length + 10,
			distinctBytes: chunk.length + 10,
		});
	});
});

describe('the split layout', () => {
	it.each([
		['heading first', '# Title\n\nFirst paragraph\nof two lines.\n\nBody.\n'],
		['frontmatter', '---\ntitle: Named\ndraft: true\n---\n\n# Title\n\nFirst.\n\nBody.\n'],
		['heading after the first paragraph', 'First.\n\n# Title\n\nBody.\n'],
		['no paragraph', '# Title\n'],
	])('keeps what the index reads: %s', (_, raw) => {
		const [full, head] = [parseFrontmatter(raw), parseFrontmatter(documentHead(raw))];
		expect(head.frontmatter).toEqual(full.frontmatter);
		expect(deriveTitle(head.body)).toBe(deriveTitle(full.body));
		expect(head.body.includes('First')).toBe(full.body.includes('First'));
		expect(head.body).not.toContain('Body.');
	});

	const manifest = [
		"const rawModules = import.meta.glob(['/docs/**/*.md'], {",
		"\tquery: '?raw',",
		'}) as Record<string, string>;',
		'export function getRawMarkdown(path: string): string | null {',
		'\treturn rawModules[path] ?? null;',
		'}',
	].join('\n');

	it('moves the text out of the index and into a module of its own', () => {
		const index = headManifest(manifest, { '/docs/a.md': '# A' });
		expect(index).toContain('{"/docs/a.md":"# A"}');
		expect(index).not.toContain('import.meta.glob');
		expect(textModule(manifest)).toContain("import.meta.glob(['/docs/**/*.md']");
	});

	it('stops when the module it rewrites has changed', () => {
		expect(() => headManifest('const rawModules = {};', {})).toThrow('no longer matches');
		expect(() => textModule('')).toThrow('no document glob');
		expect(() => buildTimeBodies('')).toThrow('no longer matches');
	});
});

describe('the behavior comparison', () => {
	const answers = (digests: Record<string, string>): Answers =>
		Object.fromEntries(
			Object.entries(digests).map(([name, digest]) => [name, { answeredBy: 'function', status: 200, digest }]),
		);

	it('reports a changed or missing answer, and sets apart one that changes by itself', () => {
		const wired = answers({ same: 'a', changed: 'b', live: 'c', gone: 'd' });
		const repeated = answers({ same: 'a', changed: 'b', live: 'x', gone: 'd' });
		expect(differences(wired, repeated, answers({ same: 'a', changed: 'z', live: 'y' }))).toEqual({
			unsteady: ['live'],
			changed: ['changed', 'gone'],
		});
	});

	it('ignores only what is random per render', () => {
		expect(steady('<script nonce="abc=">')).toBe(steady('<script nonce="xyz=">'));
		expect(steady('one word')).not.toBe(steady('another word'));
	});
});
