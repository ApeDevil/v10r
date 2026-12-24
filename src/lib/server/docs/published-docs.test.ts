import { describe, expect, it, vi } from 'vitest';
import { getManifest, renderDoc, renderRootDoc } from './loader';
import { ROOT_DOCS } from './markdown-urls';

const pipeline = vi.hoisted(() => ({ failed: undefined as true | undefined }));

vi.mock('#lib/server/blog/pipeline.ts', () => ({
	renderBlogPost: async (markdown: string) => ({ html: markdown, toc: [], embeds: [], failed: pipeline.failed }),
}));

describe('published docs', () => {
	it('list no hub, blocked or unrouted document', () => {
		const sources = Object.values(getManifest())
			.flat()
			.map((entry) => entry.sourcePath);
		expect(sources).toContain('docs/blueprint/i18n.md');
		expect(sources.filter((path) => /README\.md$|^docs\/(guides|afs|blueprint\/desk)\//.test(path))).toEqual([]);
		expect(sources).not.toContain('docs/blueprint/blog.md');
	});

	it('answer nothing for a page the manifest does not list', async () => {
		expect(await renderDoc('blueprint', 'blog')).toBeNull();
		expect(await renderRootDoc('package')).toBeNull();
	});

	it('render their title once, in the page header', async () => {
		const page = await renderDoc('blueprint', 'i18n');
		expect(page?.entry.title).toBeTruthy();
		expect(page?.html).not.toMatch(/^\s*# /);
	});

	it('stop the build when a page does not render', async () => {
		pipeline.failed = true;
		await expect(renderDoc('blueprint', 'i18n')).rejects.toThrow('docs/blueprint/i18n.md did not render');
		await expect(renderRootDoc(ROOT_DOCS[0].slug)).rejects.toThrow('did not render');
	});
});
