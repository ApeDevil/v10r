import { describe, expect, it } from 'vitest';
import { MIN_NARRATED_WORDS } from '#lib/read-aloud/eligibility.ts';
import { renderBlogPost } from './pipeline';

const words = (count: number) => Array.from({ length: count }, (_, index) => `word${index % 7}`).join(' ');
const prose = (count: number) => `${words(count)}.`;
const controls = (html: string) =>
	[...html.matchAll(/data-read-aloud="([^"]*)"/g)].map((match) => match[1]).filter(Boolean);
const en = { narration: { lang: 'en' as const } };

describe('Adaptive Content Narration in the markdown pipeline', () => {
	it('offers one control per substantial section and none on a short one, at the threshold', async () => {
		const markdown = [
			'## Long enough',
			prose(MIN_NARRATED_WORDS - 1), // with the heading's two words, over the line
			'## One word short',
			prose(MIN_NARRATED_WORDS - 5),
		].join('\n\n');
		const { html, narration } = await renderBlogPost(markdown, en);
		expect(controls(html)).toEqual(['long-enough']);
		expect(narration?.sections.map((section) => [section.id, section.reason])).toEqual([
			['long-enough', 'substantial'],
			['one-word-short', 'too-short'],
		]);
	});

	it('reads a subsection with its section: one control, never one per heading', async () => {
		const markdown = ['## Section', prose(40), '### Part one', prose(40), '### Part two', prose(40)].join('\n\n');
		const { html } = await renderBlogPost(markdown, en);
		expect(controls(html)).toEqual(['section']);
		expect(html).toContain('<h3 id="part-one">Part one</h3>');
	});

	it('takes the highest rank as the section rank when a document has no h2', async () => {
		const markdown = ['### Only threes', prose(80), '#### Below', prose(10)].join('\n\n');
		expect(controls((await renderBlogPost(markdown, en)).html)).toEqual(['only-threes']);
	});

	it('counts prose only: a section of code, a table and a list of links has no control', async () => {
		const code = `\`\`\`ts\n${Array.from({ length: 40 }, (_, index) => `const value${index} = compute(${index});`).join('\n')}\n\`\`\``;
		const table = `| a | b |\n|---|---|\n${Array.from({ length: 20 }, () => `| ${words(5)} | ${words(5)} |`).join('\n')}`;
		const links = Array.from(
			{ length: 25 },
			(_, index) => `- [A document title ${index}](https://example.com/${index})`,
		).join('\n');
		const markdown = ['## Code and links', 'A short caption.', code, table, links].join('\n\n');
		const { html, narration } = await renderBlogPost(markdown, en);
		expect(controls(html)).toEqual([]);
		expect(narration?.sections[0].words).toBeLessThan(10);
	});

	it('includes a substantial explanatory list', async () => {
		const list = Array.from({ length: 8 }, () => `- ${prose(10)}`).join('\n');
		expect(controls((await renderBlogPost(['## Steps', list].join('\n\n'), en)).html)).toEqual(['steps']);
	});

	it('leaves the lead before the first heading and a heading-less document without a control', async () => {
		expect(controls((await renderBlogPost(prose(300), en)).html)).toEqual([]);
		const { html } = await renderBlogPost([prose(300), '## Then', 'Short.'].join('\n\n'), en);
		expect(controls(html)).toEqual([]);
	});

	it('follows the author: a comment under a heading for its section, before the first one for the document', async () => {
		const section = [
			'## Hidden',
			'<!-- narration: never -->',
			prose(100),
			'## Short',
			'<!-- narration: always -->',
			'Two words.',
		];
		expect(controls((await renderBlogPost(section.join('\n\n'), en)).html)).toEqual(['short']);
		const document = ['<!-- narration: never -->', '## First', prose(100), '## Second', prose(100)];
		expect(controls((await renderBlogPost(document.join('\n\n'), en)).html)).toEqual([]);
		const unknown = ['## Kept', '<!-- narration: sometimes -->', prose(100)];
		expect(controls((await renderBlogPost(unknown.join('\n\n'), en)).html)).toEqual(['kept']);
	});

	it('places a hidden control beside the heading and one template in the document language', async () => {
		const { html } = await renderBlogPost(
			['## Erster Abschnitt', prose(80), '## Zweiter Abschnitt', prose(80)].join('\n\n'),
			{
				narration: { lang: 'de' },
			},
		);
		expect(html).toContain(
			'<div class="read-aloud-head"><h2 id="erster-abschnitt">Erster Abschnitt</h2><button type="button" class="read-aloud" hidden data-read-aloud="erster-abschnitt"></button></div>',
		);
		// The words and names travel once per document, with the place of each section's title.
		expect(html.match(/<template data-read-aloud-template="">/g)).toHaveLength(1);
		expect(html).toContain('data-read-aloud-name="Vorlesen: {section}"');
		expect(html).toContain('data-read-aloud-stop-name="Vorlesen stoppen: {section}"');
		expect(html).toMatch(/<template data-read-aloud-template=""><button[^>]*\shidden=""[^>]*>[\s\S]*Vorlesen<\/span>/);
		expect(html).not.toContain('<!--');
	});

	it('adds no template to a document without a control', async () => {
		const { html } = await renderBlogPost(['## Short', 'Two words.'].join('\n\n'), en);
		expect(html).not.toContain('data-read-aloud');
	});

	it('changes nothing for a render that did not ask for narration (a desk preview)', async () => {
		const { html, narration } = await renderBlogPost(['## Section', prose(200)].join('\n\n'));
		expect(controls(html)).toEqual([]);
		expect(narration).toBeUndefined();
	});

	it('inherits: a new ordinary section in a narrated document gets its control without anyone placing it', async () => {
		const before = ['## Existing', prose(100)];
		const after = [...before, '## Added later', prose(100)];
		expect(controls((await renderBlogPost(before.join('\n\n'), en)).html)).toEqual(['existing']);
		expect(controls((await renderBlogPost(after.join('\n\n'), en)).html)).toEqual(['existing', 'added-later']);
	});

	it("never lets the author's raw HTML through, now that the stringifier writes the pipeline's own", async () => {
		const markdown = [
			'## Section',
			prose(100),
			'<script>alert(1)</script>',
			'<button data-read-aloud="x">fake</button>',
		];
		const { html } = await renderBlogPost(markdown.join('\n\n'), en);
		expect(html).not.toContain('<script');
		expect(controls(html)).toEqual(['section']);
	});
});
