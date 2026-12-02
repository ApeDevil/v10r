import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSidebarWidth, SIDEBAR_WIDTH, sidebarGeometry } from './sidebar-width';

/** The pre-hydration copy of the geometry formula in `app.html`, run as written. */
function appHtmlGeometry(width: number): { icon: number; item: number; rail: number } {
	const html = readFileSync(join(process.cwd(), 'src/app.html'), 'utf8');
	const formula = html.match(/const icon = .*?\n.*?const item = .*?\n.*?const rail = .*?;/s)?.[0];
	if (!formula) throw new Error('app.html: the sidebar geometry formula was not found');
	return new Function('sw', `${formula.replace(/\/\/[^\n]*/g, '')}\nreturn { icon, item, rail };`)(width);
}

describe('sidebar width', () => {
	it('app.html computes the same geometry as sidebarGeometry for every width', () => {
		for (let w = SIDEBAR_WIDTH.min; w <= SIDEBAR_WIDTH.max; w++) {
			expect(appHtmlGeometry(w), `width ${w}`).toEqual(sidebarGeometry(w));
		}
	});

	it('accepts only whole widths in range; anything else is no value', () => {
		expect(parseSidebarWidth('240')).toBe(240);
		expect(parseSidebarWidth(undefined)).toBeNull();
		expect(parseSidebarWidth('159')).toBeNull();
		expect(parseSidebarWidth('321')).toBeNull();
		expect(parseSidebarWidth('240.5')).toBeNull();
		expect(parseSidebarWidth('abc')).toBeNull();
	});

	it('app.html reads the same cookie the server reads', () => {
		const html = readFileSync(join(process.cwd(), 'src/app.html'), 'utf8');
		expect(html).toContain(`${SIDEBAR_WIDTH.cookie}=`);
	});
});
