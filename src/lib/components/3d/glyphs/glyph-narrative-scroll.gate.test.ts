import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const source = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const component = source('./GlyphNarrative.svelte');
const styles = source('./glyph-narrative.css');

test('the narrative reads the scroll and never takes it', () => {
	const listeners = [...component.matchAll(/addEventListener\('(\w+)', \w+(.*)\);/g)];
	expect(listeners.map(([, event]) => event).sort()).toEqual(['resize', 'scroll']);
	for (const [, , options] of listeners) expect(options).toBe(', { passive: true }');
	expect(component).not.toMatch(
		/preventDefault|scrollTo|scrollBy|scrollTop\s*=|scrollIntoView|on(wheel|touch\w+|keydown)/,
	);
	expect(styles).not.toMatch(
		/scroll-snap|overscroll-behavior|scroll-behavior|touch-action|overflow(-y)?:\s*(hidden|scroll|auto)/,
	);
});
