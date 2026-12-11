/**
 * The words of the landing page's spatial narrative, resolved in the build for the locale being
 * written, beside the model's five pictures. Only `+page.server.ts` imports this module's values,
 * so the words travel once, in one language; components import only its types.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	EMERGENCE_CHAPTERS,
	type EmergenceChapter,
	type EmergencePicture,
	emergencePictures,
} from './emergence-narrative.ts';

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const CHAPTER_WORDS: Record<EmergenceChapter, Record<'title' | 'body' | 'picture', Words>> = {
	complexity: {
		title: m.home_emergence_complexity_title,
		body: m.home_emergence_complexity_body,
		picture: m.home_emergence_complexity_picture,
	},
	understanding: {
		title: m.home_emergence_understanding_title,
		body: m.home_emergence_understanding_body,
		picture: m.home_emergence_understanding_picture,
	},
	refinement: {
		title: m.home_emergence_refinement_title,
		body: m.home_emergence_refinement_body,
		picture: m.home_emergence_refinement_picture,
	},
	emulation: {
		title: m.home_emergence_emulation_title,
		body: m.home_emergence_emulation_body,
		picture: m.home_emergence_emulation_picture,
	},
	foundations: {
		title: m.home_emergence_foundations_title,
		body: m.home_emergence_foundations_body,
		picture: m.home_emergence_foundations_picture,
	},
};

/** Where "skip" goes: the heading of the discipline gateways the narrative ends in. */
export const EMERGENCE_AFTER = 'home-disciplines-title';

export interface EmergenceStory {
	title: string;
	lede: string;
	skip: string;
	chaptersLabel: string;
	after: string;
	identity: { classification: string; tagline: string };
	chapters: Array<{
		id: EmergenceChapter;
		title: string;
		body: string;
		pictureLabel: string;
		picture: EmergencePicture;
	}>;
}

/** The ids the narrative's Read aloud control reads, in order: the lede, then each chapter's heading and text. */
export const EMERGENCE_READING = [
	'emergence-lede',
	...EMERGENCE_CHAPTERS.flatMap((id) => [`emergence-${id}-title`, `emergence-${id}-body`]),
];

export function emergenceStory(locale: Locale): EmergenceStory {
	const opts = { locale };
	const pictures = emergencePictures();
	return {
		title: m.home_emergence_title({}, opts),
		lede: m.home_emergence_lede({}, opts),
		skip: m.home_emergence_skip({}, opts),
		chaptersLabel: m.home_emergence_chapters({}, opts),
		after: EMERGENCE_AFTER,
		identity: {
			classification: m.home_hero_classification({}, opts),
			tagline: m.home_hero_tagline({}, opts),
		},
		chapters: EMERGENCE_CHAPTERS.map((id, index) => ({
			id,
			title: CHAPTER_WORDS[id].title({}, opts),
			body: CHAPTER_WORDS[id].body({}, opts),
			pictureLabel: CHAPTER_WORDS[id].picture({}, opts),
			picture: pictures[index],
		})),
	};
}
