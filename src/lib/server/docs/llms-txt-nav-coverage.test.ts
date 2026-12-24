import { describe, expect, it } from 'vitest';
import { DISCIPLINE_HREFS } from '#lib/nav/disciplines.ts';
import { navItems } from '#lib/nav/index.ts';
import { buildLlmsTxt } from './llms-txt';
import { linksNavSection, navSectionsWithoutCoverage, UNLINKED_NAV_SECTIONS } from './llms-txt-nav-coverage';
import { getManifest } from './manifest';

const output = () => buildLlmsTxt(getManifest());
const navHrefs = [...navItems.map((item) => item.href), ...DISCIPLINE_HREFS];

describe('llms.txt coverage of the top-level navigation', () => {
	it('links every top-level nav section or classifies it as unlinked', () => {
		expect(navHrefs.length).toBeGreaterThan(5);
		expect(navSectionsWithoutCoverage(navHrefs, output())).toEqual([]);
	});

	it('fails on a new top-level nav section that is neither linked nor classified', () => {
		expect(navSectionsWithoutCoverage([...navHrefs, '/unclassified-section'], output())).toEqual([
			'/unclassified-section',
		]);
	});

	it('classifies only nav sections that exist and are not linked', () => {
		const text = output();
		for (const href of Object.keys(UNLINKED_NAV_SECTIONS)) {
			expect(navHrefs, href).toContain(href);
			expect(linksNavSection(text, href), href).toBe(false);
		}
	});

	it('gives every unlinked section a reason', () => {
		for (const [href, section] of Object.entries(UNLINKED_NAV_SECTIONS)) {
			expect(section.reason.trim(), href).not.toBe('');
		}
	});
});
