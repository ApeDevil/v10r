import type { Lexicon, LexiconGateContext, LexiconRegistryView } from './lexicon.ts';

export interface WorldCanon {
	scopes: readonly string[];
	concepts: readonly { key: string; name: string; scope: string }[];
	retiredKeys: readonly string[];
}

export const WORLD_CANON: WorldCanon = {
	scopes: ['cosmos', 'geography', 'story'],
	concepts: [
		{ key: 'universe', name: 'Universe', scope: 'cosmos' },
		{ key: 'planet', name: 'Planet', scope: 'cosmos' },
		{ key: 'location', name: 'Location', scope: 'geography' },
		{ key: 'region', name: 'Region', scope: 'geography' },
		{ key: 'story-setting', name: 'Story setting', scope: 'story' },
	],
	retiredKeys: ['old-world'],
};

export function canonRegistryView(canon: WorldCanon): LexiconRegistryView {
	return {
		categories: canon.scopes.map((scope) => ({ id: scope })),
		patterns: canon.concepts.map((concept) => ({
			id: concept.key,
			title: concept.name,
			category: concept.scope,
			capabilities: [],
		})),
	};
}

export const WORLD_LEXICON: Lexicon = {
	format: 1,
	entries: [
		{
			target: { kind: 'record', id: 'universe' },
			context: 'cosmos',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'Universum', lang: 'de', kind: 'preferred' },
				{ text: 'вселенная', lang: 'ru', kind: 'preferred' },
				{ text: 'cosmos', lang: 'en', kind: 'equivalent' },
				{ text: 'Weltall', lang: 'de', kind: 'equivalent' },
				{ text: 'космос', lang: 'ru', kind: 'equivalent' },
				{ text: 'multiverse', lang: 'en', kind: 'broader' },
			],
		},
		{
			target: { kind: 'record', id: 'planet' },
			context: 'cosmos',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'world', lang: 'en', kind: 'equivalent' },
				{ text: 'Welt', lang: 'de', kind: 'equivalent' },
				{ text: 'мир', lang: 'ru', kind: 'equivalent' },
			],
		},
		{
			target: { kind: 'record', id: 'story-setting' },
			context: 'story',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'world', lang: 'en', kind: 'equivalent' },
				{ text: 'Welt', lang: 'de', kind: 'equivalent' },
				{ text: 'мир', lang: 'ru', kind: 'equivalent' },
				{ text: 'storyworld', lang: 'en', kind: 'equivalent' },
			],
		},
		{
			target: { kind: 'record', id: 'location' },
			context: 'geography',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'place', lang: 'en', kind: 'equivalent' },
				{ text: 'Ort', lang: 'de', kind: 'equivalent' },
				{ text: 'место', lang: 'ru', kind: 'equivalent' },
				{ text: 'spot', lang: 'en', kind: 'hidden' },
				{ text: 'landmark', lang: 'en', kind: 'narrower' },
				{ text: 'territory', lang: 'en', kind: 'related', refers: { kind: 'record', id: 'region' } },
			],
		},
		{
			target: { kind: 'record', id: 'region' },
			context: 'geography',
			status: 'reviewed',
			provenance: 'le-1',
			labels: [
				{ text: 'zone', lang: 'en', kind: 'equivalent' },
				{ text: 'Gebiet', lang: 'de', kind: 'equivalent' },
			],
		},
	],
	ambiguities: [
		{
			text: 'world',
			lang: 'en',
			targets: [
				{ kind: 'record', id: 'planet' },
				{ kind: 'record', id: 'story-setting' },
			],
			note: 'A physical planet in cosmology, the frame of a story in narrative.',
		},
		{
			text: 'Welt',
			lang: 'de',
			targets: [
				{ kind: 'record', id: 'planet' },
				{ kind: 'record', id: 'story-setting' },
			],
			note: 'As world.',
		},
		{
			text: 'мир',
			lang: 'ru',
			targets: [
				{ kind: 'record', id: 'planet' },
				{ kind: 'record', id: 'story-setting' },
			],
			note: 'As world; the word also means peace, which this vocabulary does not name.',
		},
	],
	removed: [],
};

const STOPWORDS = new Set(['the', 'of', 'a']);

export const WORLD_GATE_CONTEXT: LexiconGateContext = {
	retiredTerms: ['realm'],
	termLock: [{ en: 'place', de: 'Ort', ru: 'место' }],
	searchTerms: (text) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !STOPWORDS.has(word)),
};
