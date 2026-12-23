import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { DISCIPLINE_HREFS } from '#lib/nav/disciplines.ts';
import { navItems } from '#lib/nav/nav.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { homeGateways } from './home-gateways.ts';

describe('landing gateways', () => {
	it('presents every discipline as a main navigation entry, in navigation order', () => {
		const navOrder = navItems.map((item) => item.href).filter((href) => DISCIPLINE_HREFS.includes(href as never));
		expect(homeGateways('en').disciplines.gateways.map((gateway) => gateway.href)).toEqual(navOrder);
	});

	it.each(locales)('links each gateway to its canonical page in %s', (locale) => {
		const { disciplines, showcases: overview } = homeGateways(locale);
		const prefix = locale === 'en' ? '' : `/${locale}`;
		for (const gateway of disciplines.gateways) {
			expect(gateway.link).toBe(`${prefix}${gateway.href}`);
			expect(gateway.label.length).toBeGreaterThan(0);
			expect(gateway.why.length).toBeGreaterThan(0);
		}
		expect(overview.link).toBe(`${prefix}/showcases`);
	});

	it('summarises every showcase: named or counted under its direction', () => {
		const { directions } = homeGateways('en').showcases;
		const named = directions.reduce((sum, direction) => sum + direction.named.length, 0);
		const counted = directions.reduce((sum, direction) => sum + Number(direction.more?.match(/\d+/)?.[0] ?? 0), 0);
		expect(named + counted).toBe(showcases.length);
	});
});
