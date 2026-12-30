import type { HologramTalk } from '#lib/holograms/hologram-talk.ts';
import type { Locale } from '#lib/i18n/index.ts';
import {
	adaptiveFeatureSupplyTalk,
	type Composition,
	type FeatureId,
	type SupplyTalkWords,
} from './adaptive-feature-supply-talk.ts';
import { type OntologyTalkWords, patternOntologyTalk } from './pattern-ontology-talk.ts';

export const VELO_TALK_IDS = ['supply', 'ontology'] as const;
export type VeloTalkId = (typeof VELO_TALK_IDS)[number];

export interface VeloPlayerWords {
	talks: string;
	play: string;
	pause: string;
	replay: string;
	previous: string;
	next: string;
	position: string;
	speed: string;
	feature: string;
	loading: string;
	unavailable: string;
	turn: string;
	step: string;
}

export interface VeloWords {
	player: VeloPlayerWords;
	supply: SupplyTalkWords;
	ontology: OntologyTalkWords;
}

const CATALOGS: Record<Locale, () => Promise<{ default: VeloWords }>> = {
	en: () => import('./velo-words.en.json'),
	de: () => import('./velo-words.de.json'),
	ru: () => import('./velo-words.ru.json'),
};

export const loadVeloWords = async (locale: Locale) => (await CATALOGS[locale]()).default;

const naming = (words: SupplyTalkWords, feature: FeatureId): SupplyTalkWords => {
	const named = (text: string) => text.replaceAll('{feature}', words.features[feature]);
	return {
		...words,
		remark: named(words.remark),
		captions: Object.fromEntries(
			Object.entries(words.captions).map(([beat, text]) => [beat, named(text)]),
		) as SupplyTalkWords['captions'],
	};
};

export const veloTalk = (
	id: VeloTalkId,
	words: VeloWords,
	feature: FeatureId,
	composition: Composition,
): HologramTalk =>
	id === 'supply'
		? adaptiveFeatureSupplyTalk(naming(words.supply, feature), feature, composition)
		: patternOntologyTalk(words.ontology, composition);
