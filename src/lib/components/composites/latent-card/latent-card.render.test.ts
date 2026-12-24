import { readFileSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import LatentCard from './LatentCard.svelte';
import type { LatentCardAction } from './latent-card';

const actions: LatentCardAction[] = [
	{ id: 'open', label: 'Open', href: '/open', tone: 'primary' },
	{ id: 'share', label: 'Share', icon: 'i-lucide-share-2' },
	{ id: 'delete', label: 'Delete', icon: 'i-lucide-trash-2', tone: 'danger' },
];

interface StyleRule {
	selector: string;
	properties: string[];
	media: string[];
}

function styleRules(): StyleRule[] {
	const source = readFileSync('src/lib/components/composites/latent-card/LatentCard.svelte', 'utf8');
	const text = (node: { start: number; end: number }) => source.slice(node.start, node.end);
	const rules: StyleRule[] = [];
	const collect = (nodes: NonNullable<ReturnType<typeof stylesheet>>['children'], media: string[]) => {
		for (const node of nodes) {
			if (node.type === 'Atrule') {
				collect((node.block?.children ?? []) as typeof nodes, [...media, node.prelude]);
			} else {
				const properties = node.block.children.flatMap((child) =>
					child.type === 'Declaration' ? [child.property] : [],
				);
				rules.push({ selector: text(node.prelude), properties, media });
			}
		}
	};
	collect(stylesheet(source)?.children ?? [], []);
	return rules;
}

const stylesheet = (source: string) => parse(source, { modern: true }).css;

const ENGAGED = /:hover|:focus-within|:focus-visible|\[data-pinned\]|\[data-centered\]/;
const EMPHASIS = ['color', 'background', 'border-color', 'border-top-color', 'box-shadow'];
const isReducedMotion = (rule: StyleRule) => rule.media.some((query) => query.includes('prefers-reduced-motion'));

describe('a latent card at rest', () => {
	it.each(['footer', 'corner'] as const)('offers every action, named and enabled (%s)', (actionsPlacement) => {
		const html = render(LatentCard, { props: { title: 'Atlas', actions, actionsPlacement } }).body;
		expect(html).toMatch(/role="group"[^>]*aria-label="[^"]*Atlas/);
		for (const { label } of actions) expect(html).toContain(label);
		expect(html).toContain('href="/open"');
		expect(html).not.toMatch(/\sdisabled(?=[\s>=])|aria-disabled/);
	});

	it('is styled with the muted text colour, not with opacity', () => {
		const rules = styleRules();
		expect(rules.some((rule) => rule.selector === '.latent-card :global(.latent-action)')).toBe(true);
		expect(rules.filter((rule) => rule.properties.includes('opacity'))).toEqual([]);
	});
});

describe('engaging a latent card', () => {
	const engaged = styleRules().filter((rule) => ENGAGED.test(rule.selector) && !isReducedMotion(rule));

	it('changes emphasis only, so nothing moves and nothing appears', () => {
		expect(engaged.length).toBeGreaterThan(5);
		for (const rule of engaged) {
			expect(
				rule.properties.filter((property) => !EMPHASIS.includes(property)),
				rule.selector,
			).toEqual([]);
		}
	});

	it('reacts to hover only where hover exists', () => {
		const hover = engaged.filter((rule) => rule.selector.includes(':hover'));
		expect(hover.length).toBeGreaterThan(0);
		for (const rule of hover) expect(rule.media, rule.selector).toContain('(hover: hover)');
	});

	it('needs no script for the keyboard', () => {
		expect(engaged.some((rule) => rule.selector.includes(':focus-within') && rule.media.length === 0)).toBe(true);
	});
});
