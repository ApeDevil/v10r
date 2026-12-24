import { describe, expect, it } from 'vitest';
import { hydrationParts, withInlineStyles, withoutHydration } from './unhydrated-document.ts';
import { parseStyles, restingSelector, selectorsOf, splitOutside, usedStyles } from './used-styles.ts';

const DOCUMENT = `<html><head>
		<link href="/a.css" rel="stylesheet">
		<link rel="modulepreload" href="/start.js">
		<link href="/b.css" rel="stylesheet">
		<script>applyTheme()</script>
		<script type="application/ld+json">{"name":"v10r"}</script>
	</head><body><!--[--><p>Text<!-- a note --></p><!--[-1--><!--]--><!---->
			<script>
				{ __sveltekit_1x = { base: "" }; kit.start(app, element, { node_ids: [0, 4], data: [null,{type:"data"}], form: null }); }
			</script>
	</body></html>`;

describe('a document without its hydration', () => {
	it('loses the start script, the module preloads and the hydration comments, and nothing else', () => {
		const html = withoutHydration(DOCUMENT);
		expect(html).not.toMatch(/__sveltekit|modulepreload|<!--\[|<!--\]|<!---->/);
		expect(html).toContain('<script>applyTheme()</script>');
		expect(html).toContain('application/ld+json');
		expect(html).toContain('<p>Text<!-- a note --></p>');
	});

	it('names the page data the document carries a second time', () => {
		expect(hydrationParts(DOCUMENT).pageData).toBe('data: [null,{type:"data"}], form:');
	});

	it('takes one inline sheet in place of every stylesheet', () => {
		const html = withInlineStyles(DOCUMENT, 'p{content:"$&"}');
		expect(html.match(/<style>/g)).toHaveLength(1);
		expect(html).toContain('p{content:"$&"}');
		expect(html).not.toContain('rel="stylesheet"');
	});
});

describe('the styles a page uses', () => {
	const css = [
		'@layer base;',
		'@font-face{font-family:Body;src:url(/body.woff2)}@font-face{font-family:Other;src:url(/other.woff2)}',
		'@font-face{font-family:Body Fallback;src:local(Arial)}@font-face{font-family:Other Fallback;src:local(Arial)}',
		':root{--used:1px;--unused:2px;font-family:Body,Body Fallback;--chained:var(--used)}',
		'.kept,.dropped{-webkit-mask:url("data:image/svg+xml;utf8,<svg a=\'}\'/>");mask:var(--chained)}',
		'@media (min-width:768px){.kept:hover{animation:slide 1s}.dropped{color:red}}',
		'@media print{.dropped{color:red}}',
		'@keyframes slide{to{left:0}}@keyframes idle{to{left:0}}',
	].join('');
	const rules = parseStyles(css);
	const kept = usedStyles(rules, {
		matched: new Set([':root', '.kept', '.kept:hover']),
		fonts: ['body.woff2'],
		markup: '',
	});

	it('keeps matched selectors as written, in every viewport', () => {
		expect(kept).toContain('.kept{-webkit-mask:url("data:image/svg+xml;utf8,<svg a=\'}\'/>");mask:var(--chained)}');
		expect(kept).toContain('@media (min-width:768px){.kept:hover{animation:slide 1s}}');
		expect(kept).not.toContain('.dropped');
		expect(kept).not.toContain('@media print');
	});

	it('follows custom properties, keyframes and font files to what is still used', () => {
		expect(kept).toContain('--used:1px');
		expect(kept).toContain('--chained');
		expect(kept).not.toContain('--unused');
		expect(kept).toContain('@keyframes slide');
		expect(kept).not.toContain('idle');
		expect(kept).toContain('/body.woff2');
		expect(kept).not.toContain('/other.woff2');
		expect(kept).toContain('@font-face{font-family:Body Fallback;src:local(Arial)}');
		expect(kept).not.toContain('Other Fallback');
	});

	it('lists each selector once and splits only outside brackets', () => {
		expect(selectorsOf(rules)).toEqual([':root', '.kept', '.dropped', '.kept:hover']);
		expect(splitOutside(':is(a,b),c', ',')).toEqual([':is(a,b)', 'c']);
	});

	it.each([
		['.a:hover', '.a'],
		['.hover\\:x:hover', '.hover\\:x'],
		['.a:hover:not(:disabled)', '.a'],
		['::selection', '*'],
		['.a>:first-child', '.a>:first-child'],
		['.a>:hover+.b', '.a>*+.b'],
		['.a:focus-visible::before', '.a'],
	])('reads %s as the element %s', (selector, resting) => {
		expect(restingSelector(selector)).toBe(resting);
	});
});
