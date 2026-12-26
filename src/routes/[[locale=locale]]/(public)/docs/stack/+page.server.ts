import { type DocEntry, STACK_LAYER_ORDER } from '#lib/docs/types.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { stackOverview } from './_sections/stack-overview.ts';

export const load = ({ locals: { locale } }) => {
	const entries = getManifest().stack;
	const byLayer = new Map<string, DocEntry[]>();
	for (const e of entries) {
		const key = e.layer ?? 'other';
		if (!byLayer.has(key)) byLayer.set(key, []);
		byLayer.get(key)?.push(e);
	}
	const ordered = STACK_LAYER_ORDER.filter((l) => byLayer.has(l)).map((layer) => ({
		layer,
		items: byLayer.get(layer) ?? [],
	}));
	for (const [layer, items] of byLayer) {
		if (!STACK_LAYER_ORDER.includes(layer as (typeof STACK_LAYER_ORDER)[number])) {
			ordered.push({ layer: layer as (typeof STACK_LAYER_ORDER)[number], items });
		}
	}
	return { title: 'Stack — Docs', overview: stackOverview(locale), layers: ordered };
};
