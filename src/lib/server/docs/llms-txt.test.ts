import { describe, expect, it } from 'vitest';
import { UNPUBLISHED_DOCS, UNPUBLISHED_PREFIXES } from '#lib/docs/unpublished-docs.ts';
import { buildLlmsArea, buildLlmsTxt, LLMS_TXT_MAX_CHARS, llmsAreas, PROD_ORIGIN } from './llms-txt';
import { getManifest } from './manifest';
import { markdownHrefFor, ROOT_DOCS, resolveMarkdownRequest } from './markdown-urls';

const map = buildLlmsTxt(getManifest());
const areas = llmsAreas(getManifest());
const files = [map, ...areas.map((area) => buildLlmsArea(area))];
const linkLines = files.flatMap((file) => file.split('\n').filter((line) => line.startsWith('- [')));
const docsPaths = files.flatMap((file) =>
	[...file.matchAll(/\(https:\/\/www\.v10r\.dev(\/docs\/[^)]+\.md)\)/g)].map(([, path]) => path),
);

describe('buildLlmsTxt', () => {
	it('is small enough to be read whole', () => {
		expect(map.length).toBeLessThan(LLMS_TXT_MAX_CHARS);
	});

	it('follows the llmstxt.org shape: H1 first, blockquote summary next', () => {
		const lines = map.split('\n').filter((line) => line.trim() !== '');
		expect(lines[0]).toBe('# Velociraptor (v10r)');
		expect(lines[1]).toMatch(/^> /);
	});

	it('says the rules and how to connect, then links each area, the patterns first', () => {
		const headings = map.split('\n').filter((line) => line.startsWith('## '));
		expect(headings).toEqual([
			'## Instructions for LLM agents',
			'## How to connect',
			'## Pattern Library',
			'## Documentation',
			'## Heat pump product browser',
			'## Optional',
		]);
		for (const { id, title } of areas) expect(map).toContain(`[${title}](${PROD_ORIGIN}/llms/${id}.txt)`);
		for (const doc of ROOT_DOCS) expect(map).toContain(`[${doc.title}](${PROD_ORIGIN}/docs/${doc.slug}.md)`);
	});

	it('gives each area its own file name', () => {
		expect(new Set(areas.map(({ id }) => id)).size).toBe(areas.length);
	});

	it('is deterministic', () => {
		expect(buildLlmsTxt(getManifest())).toBe(map);
	});

	it('links every published document', () => {
		const published = Object.values(getManifest()).flat().map(markdownHrefFor);
		expect(published.length).toBeGreaterThan(100);
		expect(new Set(docsPaths)).toEqual(new Set([...published, ...ROOT_DOCS.map(({ slug }) => `/docs/${slug}.md`)]));
	});

	it('links only addresses that answer with Markdown', () => {
		for (const path of docsPaths) expect(resolveMarkdownRequest(path), path).not.toBeNull();
	});

	it('describes every link in complete sentences', () => {
		for (const line of linkLines) {
			expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/www\.v10r\.dev\/\S+\): .+[.!?]$/);
			expect(line).not.toContain('…');
		}
	});

	it('never names a document without a page', () => {
		for (const blocked of [...UNPUBLISHED_DOCS, ...UNPUBLISHED_PREFIXES])
			for (const file of files) expect(file).not.toContain(blocked);
	});
});
