import { expect, it, vi } from 'vitest';

const shiki = vi.hoisted(() => ({ failures: 0 }));

vi.mock('#lib/server/shiki.ts', async (original) => {
	const actual = await original<typeof import('#lib/server/shiki.ts')>();
	return {
		...actual,
		getHighlighter: () =>
			shiki.failures-- > 0 ? Promise.reject(new Error('grammar unavailable')) : actual.getHighlighter(),
	};
});

const { renderBlogPost } = await import('./pipeline');

const RUNNING_TAG = /^(script|style|iframe|object|embed|form|svg|math|base|link|meta|template)$/i;
const SAFE_ADDRESS = /^(?:https?:|mailto:|[/#?.]|[^:]*$)/i;
const TAG = /<([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g;

/** What a browser would run or load, read tag by tag as it would split them, quotes included. */
function hazardsIn(html: string): string[] {
	const hazards: string[] = [];
	for (const [, tag, attributes] of html.matchAll(TAG)) {
		if (RUNNING_TAG.test(tag)) hazards.push(`<${tag}>`);
		for (const [, name, quoted = ''] of attributes.matchAll(ATTRIBUTE)) {
			const value = quoted.replace(/^["']|["']$/g, '');
			if (/^(?:on|srcdoc)/i.test(name)) hazards.push(name);
			if (/^(?:href|src|xlink:href|action|formaction)$/i.test(name) && !SAFE_ADDRESS.test(value))
				hazards.push(`${name}=${value}`);
			if (/^style$/i.test(name) && /url\s*\(|expression|position|display/i.test(value)) hazards.push(`style=${value}`);
		}
	}
	return hazards;
}

it.each([
	['a script element', '<script>alert(1)</script>'],
	['an event handler', 'a <img src=x onerror=alert(1)> b'],
	['an svg', '<svg onload=alert(1)><script>alert(1)</script></svg>'],
	['a frame document', '<iframe srcdoc="<script>alert(1)</script>"></iframe>'],
	['a script link', '[x](javascript:alert(1))'],
	['an encoded script link', '[x](&#106;avascript&#58;alert(1))'],
	['a mixed-case script autolink', '<JaVaScRiPt:alert(1)>'],
	['a script reference link', '[x][r]\n\n[r]: javascript:alert(1)'],
	['a data link', '[x](data:text/html;base64,PHNjcmlwdD4=)'],
	['a script image', '![x](javascript:alert(1))'],
	['an image title that closes its attribute', '![x](/a.png "\\" onerror=alert(1) x=\\"")'],
	['a code language that closes its attribute', '```"><img/src=x/onerror=alert(1)>\ncode\n```'],
	['directive attributes', '::embed[x]{onclick="alert(1)" style="position:fixed" src="javascript:alert(1)"}'],
	['a container directive', ':::callout{type="\\"><script>alert(1)</script>" onmouseover="alert(1)"}\ntext\n:::'],
	['heading markup', '## <img src=x onerror=alert(1)> title'],
	['a footnote', 'a[^1]\n\n[^1]: <script>alert(1)</script> [x](javascript:alert(1))'],
	['a table cell', '| a |\n|---|\n| <img src=x onerror=alert(1)> |'],
])('publishes nothing that runs from %s', async (_case, markdown) => {
	const { html, failed } = await renderBlogPost(`${markdown}\n\nplain text`, { narration: { lang: 'en' } });
	expect(failed).toBeUndefined();
	expect(html).toContain('plain text');
	expect(hazardsIn(html)).toEqual([]);
});

it('recognizes each hazard it looks for', () => {
	expect(hazardsIn('<script></script><a href="javascript:x" onclick="x" style="position:fixed">a</a>')).toHaveLength(4);
});

it('marks a failed render and renders again once the cause is gone', async () => {
	vi.resetModules();
	const fresh = await import('./pipeline');
	vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
	shiki.failures = 1;
	expect((await fresh.renderBlogPost('# a')).failed).toBe(true);
	expect(await fresh.renderBlogPost('text')).toMatchObject({ html: '<p>text</p>' });
});
