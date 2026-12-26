import { describe, expect, it } from 'vitest';
import { translateDrawing } from './index.ts';

const catalogue = { 'Name the claim.': { de: 'Die Aussage benennen.', ru: 'Назовите утверждение.' } };
const german = (html: string, copy: unknown = {}) => translateDrawing(html, { locale: 'de', catalogue, copy });
const NOTE = 'Die folgende Referenz ist auf Englisch.';

describe('translating a drawn page', () => {
	it('leaves the English page as drawn', () => {
		const html = '<p lang="en">Name the claim.</p>';
		expect(translateDrawing(html, { locale: 'en', catalogue, copy: {} })).toBe(html);
	});

	it('puts the translation in place, drops the mark and adds no note', () => {
		expect(german('<section><h2>Titel</h2><p lang="en"> Name the  claim. </p></section>')).toBe(
			'<section><h2>Titel</h2><p> Die Aussage benennen. </p></section>',
		);
	});

	it('keeps the mark on what has no translation and says so once, under the heading', () => {
		const html = german(
			'<section><h2>Titel</h2><p>Einleitung</p><ul lang="en"><li>One finding</li></ul><p lang="en">Another finding</p></section>',
		);
		expect(html.split(NOTE)).toHaveLength(2);
		expect(html.indexOf(NOTE)).toBeGreaterThan(html.indexOf('</h2>'));
		expect(html.indexOf(NOTE)).toBeLessThan(html.indexOf('Einleitung'));
		expect(html).toContain('<ul lang="en"><li>One finding</li></ul>');
	});

	it('moves the mark onto the English that is left beside a translation', () => {
		const html = german('<table lang="en"><tr><td>Name the claim.</td><td>One finding</td></tr></table>');
		expect(html).toContain('<table><tr><td>Die Aussage benennen.</td><td lang="en">One finding</td></tr></table>');
	});

	it('counts the page’s own words, numerals and code as no English', () => {
		const html = german('<p lang="en">offen <span>III</span> <code>src/app.css</code></p>', { state: 'offen' });
		expect(html).toBe('<p>offen <span>III</span> <code>src/app.css</code></p>');
	});
});
