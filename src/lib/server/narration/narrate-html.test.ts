import { describe, expect, it } from 'vitest';
import { MIN_NARRATED_WORDS } from '#lib/read-aloud/eligibility.ts';
import { DOCUMENT_TARGETS } from '#lib/read-aloud/prose.ts';
import { renderBlogPost } from '#lib/server/blog/pipeline.ts';
import { parseFragment, serializeFragment } from './html-fragment.ts';
import { narrateHtml, narrationTemplateHtml, wholeReadingHtml } from './index.ts';

const words = (count: number) => Array.from({ length: count }, (_, index) => `word${index % 7}`).join(' ');
const prose = (count: number) => `${words(count)}.`;
const places = (html: string) =>
	[...html.matchAll(/ data-read-aloud="([^"]*)"/g)].map((match) => match[1]).filter(Boolean);
const section = (id: string, count: number, extra = '') =>
	`<section aria-labelledby="${id}"><h2 id="${id}"${extra}>Heading ${id}</h2><p class="muted">${prose(count)}</p></section>`;

describe('build-rendered markup as a tree', () => {
	it('writes back exactly what it read', () => {
		const html = [
			'<!--[--><section id="a" aria-labelledby="a-h" class="lead"><h2 id="a-h">A &amp; B</h2>',
			'<p class="muted">Text with &lt;code&gt;, “quotes” and a<br/>break <code>x &lt; y</code>.</p>',
			'<details open=""><summary><span class="numeral">1</span> <strong>Name.</strong></summary></details>',
			'<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0L10 10"></path></svg>',
			'<input type="checkbox" checked disabled><img src="/a.png" alt="a &quot;b&quot;"><!--]--></section>',
		].join('');
		expect(serializeFragment(parseFragment(html))).toBe(html);
	});

	it('reads text decoded and attributes as hast properties', () => {
		const tree = parseFragment(
			'<p lang="en" hidden="" data-read-aloud-skip="" aria-hidden="true" class="a b">x &amp; y</p>',
		);
		const p = tree.children[0];
		expect(p).toMatchObject({
			tagName: 'p',
			properties: { lang: 'en', hidden: true, dataReadAloudSkip: '', ariaHidden: 'true', className: ['a', 'b'] },
			children: [{ type: 'text', value: 'x & y' }],
		});
	});
});

describe('drawn markup handed to {@html}', () => {
	it('drops the hydration markers, so a component drawn last cannot end the block early', () => {
		const drawn = `<!--[--><p>Lead.</p>${section('a', 10)}<!----><!--]-->`;
		const { html } = narrateHtml(drawn, { lang: 'en', template: false });
		expect(html).not.toContain('<!--');
		expect(html).toContain('<p>Lead.</p>');
	});
});

describe('Adaptive Content Narration over composed markup', () => {
	it('decides from the content: a substantial section drawn in its own <section> gets a control, a short one none', () => {
		const { html, narration } = narrateHtml([section('long', MIN_NARRATED_WORDS), section('short', 20)].join(''), {
			lang: 'en',
		});
		expect(places(html)).toEqual(['long']);
		expect(narration.sections.map((entry) => [entry.id, entry.reason])).toEqual([
			['long', 'substantial'],
			['short', 'too-short'],
		]);
		expect(html.match(/<template data-read-aloud-template="">/g)).toHaveLength(1);
		expect(html).toContain(
			'<div class="read-aloud-head"><h2 id="long">Heading long</h2><button type="button" class="read-aloud" hidden data-read-aloud="long"></button></div>',
		);
	});

	it('inherits: a new ordinary section in composed content gets its control without anyone placing it', () => {
		const before = section('existing', 80);
		const after = before + section('added', 80);
		expect(places(narrateHtml(before, { lang: 'en' }).html)).toEqual(['existing']);
		expect(places(narrateHtml(after, { lang: 'en' }).html)).toEqual(['existing', 'added']);
	});

	it('counts prose only: tables, code, controls and skipped parts count for nothing', () => {
		const table = `<table><tbody>${`<tr><td>${words(10)}</td></tr>`.repeat(10)}</tbody></table>`;
		const html = `<section><h2 id="data">Data</h2><p>A caption.</p>${table}<pre><code>${words(80)}</code></pre><div data-read-aloud-skip=""><p>${prose(80)}</p></div></section>`;
		const { html: out, narration } = narrateHtml(html, { lang: 'en' });
		expect(places(out)).toEqual([]);
		expect(narration.sections[0].words).toBeLessThan(5);
	});

	it('weighs a block in its own language and follows a heading override', () => {
		const html = [
			section('always', 5, ' data-narration="always"'),
			section('never', 200, ' data-narration="never"'),
		].join('');
		const { html: out } = narrateHtml(html, { lang: 'de' });
		expect(places(out)).toEqual(['always']);
		// `never` leaves the section out of any whole reading too.
		expect(out).toContain('<h2 id="never" data-narration="never" data-read-aloud-skip="">');
		expect(out).toContain('Vorlesen');
	});

	it('decides a whole reading but leaves its control to the page header: one control per section', () => {
		const { html, narration } = narrateHtml([section('one', 80), section('two', 80)].join(''), {
			lang: 'en',
			template: false,
			whole: { targets: ['flow'], mode: 'document', label: 'System flow' },
		});
		expect(narration.whole?.reason).toBe('substantial');
		expect(places(html)).toEqual(['one', 'two']);
		expect(html).not.toContain('<template');
		const control = wholeReadingHtml({ targets: ['flow'], mode: 'document', label: 'System flow' });
		expect(control).toMatch(/^<button[^>]*data-read-aloud="flow"[^>]*><\/button>$/);
		expect(control).toContain('data-read-aloud-whole=""');
		expect(control).toContain('data-read-aloud-section="System flow"');
		expect(narrationTemplateHtml('ru')).toContain('Читать вслух');
		expect(narrationTemplateHtml('en', 'document')).toContain('Read aloud: the whole page, {section}');
	});

	it('offers no whole reading on a region without enough prose', () => {
		const { html, narration } = narrateHtml(section('one', 10), {
			lang: 'en',
			whole: { targets: ['x'], mode: 'section' },
		});
		expect(narration.whole?.offered).toBe(false);
		expect(html).not.toContain('data-read-aloud');
	});
});

describe('Listening to a whole document', () => {
	const document = { narration: { lang: 'en' as const, document: true } };

	it('offers one whole-page control for the header, reading the title block and the text', async () => {
		const markdown = [prose(15), '## Short one', prose(20), '## Long one', prose(80), '## Short two', prose(10)].join(
			'\n\n',
		);
		const { html, narration, wholeReading } = await renderBlogPost(markdown, document);
		expect(places(html)).toEqual(['long-one']);
		expect(places(wholeReading ?? '')).toEqual([DOCUMENT_TARGETS.join(' ')]);
		expect(wholeReading).toContain('data-read-aloud-whole=""');
		expect(narration?.whole?.words).toBeGreaterThan(MIN_NARRATED_WORDS);
		// Two models, section first: the document control is dressed from the second.
		const template = /<template data-read-aloud-template="">([\s\S]*?)<\/template>/.exec(html)?.[1] ?? '';
		expect(template.match(/<button/g)).toHaveLength(2);
		expect(template.indexOf('Read aloud: {section}')).toBeLessThan(
			template.indexOf('Read aloud: the whole page, {section}'),
		);
		expect(template).toContain('data-read-aloud-name="Read aloud: the whole page, {section}"');
	});

	it('offers it where every section is short, and not where the document is all code', async () => {
		const short = ['## A', prose(25), '## B', prose(25), '## C', prose(25)].join('\n\n');
		const { html, wholeReading } = await renderBlogPost(short, document);
		expect(places(html)).toEqual([]);
		expect(places(wholeReading ?? '')).toEqual([DOCUMENT_TARGETS.join(' ')]);
		const code = ['## Commands', '```sh\nbun run validate\n```'].join('\n\n');
		const all = await renderBlogPost(code, document);
		expect(places(all.html)).toEqual([]);
		expect(all.wholeReading).toBeUndefined();
	});

	it('leaves out a section its author marked never, and offers nothing on a document marked never', async () => {
		const markdown = ['## Kept', prose(80), '## Changelog', '<!-- narration: never -->', prose(80)].join('\n\n');
		const { html } = await renderBlogPost(markdown, document);
		expect(html).toContain('<h2 id="changelog" data-read-aloud-skip="">');
		const never = ['<!-- narration: never -->', '## First', prose(100)].join('\n\n');
		const silent = await renderBlogPost(never, document);
		expect(places(silent.html)).toEqual([]);
		expect(silent.wholeReading).toBeUndefined();
	});
});
