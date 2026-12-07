/**
 * The words and pictures of the showcase "From Intention to Architecture", resolved in the build
 * for the locale being written (as `spatial-copy.ts` does for the hub). Only `+page.server.ts`
 * imports this: the narrative's prose and glyph definitions travel in the page's data in one
 * language, and the server renders every chapter, still picture and the first frame into the
 * document before any script runs.
 */
import type {
	GlyphNarrativeChapter,
	GlyphNarrativeCopy,
	GlyphNarrativeProps,
} from '#lib/components/3d/glyphs/GlyphNarrative.svelte';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf, solidBounds } from '#lib/glyphs/glyph-pose.ts';
import { pictureBox } from '#lib/glyphs/isometric-projection.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	INTENTION_TO_ARCHITECTURE_GLYPHS,
	NARRATIVE_CHAPTERS,
	NARRATIVE_PATH,
	type NarrativeChapter,
} from '#lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts';

/** What follows the narrative on its page, and where its "skip" link goes. */
const NARRATIVE_END = 'narrative-end';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const COPY = {
	title: m.showcase_3d_narrative_title,
	lede: m.showcase_3d_narrative_lede,
	skip: m.showcase_3d_narrative_skip,
	chapters: m.showcase_3d_narrative_chapters,
	stage: (_: unknown, options: { locale: Locale }) =>
		m.showcase_3d_narrative_stage(
			{ number: '{number}', count: '{count}', title: '{title}', picture: '{picture}' },
			options,
		),
	rendering: m.showcase_3d_narrative_rendering,
	auto: m.showcase_3d_narrative_auto,
	svg: m.showcase_3d_narrative_svg,
	webgl: m.showcase_3d_narrative_webgl,
	unavailable: m.showcase_3d_narrative_unavailable,
	lost: m.showcase_3d_narrative_lost,
	stills: m.showcase_3d_narrative_stills,
	moving: m.showcase_3d_narrative_moving,
	note: m.showcase_3d_narrative_note,
} satisfies Record<keyof GlyphNarrativeCopy, Message>;

const CHAPTER_COPY: Record<NarrativeChapter, Record<'title' | 'body' | 'picture', Message>> = {
	intention: {
		title: m.showcase_3d_narrative_intention_title,
		body: m.showcase_3d_narrative_intention_body,
		picture: m.showcase_3d_narrative_intention_picture,
	},
	ontology: {
		title: m.showcase_3d_narrative_ontology_title,
		body: m.showcase_3d_narrative_ontology_body,
		picture: m.showcase_3d_narrative_ontology_picture,
	},
	selection: {
		title: m.showcase_3d_narrative_selection_title,
		body: m.showcase_3d_narrative_selection_body,
		picture: m.showcase_3d_narrative_selection_picture,
	},
	composition: {
		title: m.showcase_3d_narrative_composition_title,
		body: m.showcase_3d_narrative_composition_body,
		picture: m.showcase_3d_narrative_composition_picture,
	},
	cost: {
		title: m.showcase_3d_narrative_cost_title,
		body: m.showcase_3d_narrative_cost_body,
		picture: m.showcase_3d_narrative_cost_picture,
	},
	verification: {
		title: m.showcase_3d_narrative_verification_title,
		body: m.showcase_3d_narrative_verification_body,
		picture: m.showcase_3d_narrative_verification_picture,
	},
	realization: {
		title: m.showcase_3d_narrative_realization_title,
		body: m.showcase_3d_narrative_realization_body,
		picture: m.showcase_3d_narrative_realization_picture,
	},
};

/**
 * One square picture box around everything any station draws, with a margin: the picture keeps
 * one scale through the whole narrative, and fills more of its box than the shared glyph frame.
 */
function narrativeViewBox(): string {
	const library = glyphLibrary(INTENTION_TO_ARCHITECTURE_GLYPHS);
	const [left, top, right, bottom] = NARRATIVE_PATH.flatMap((station) =>
		poseOf(library, station.glyph).solids.map((solid) => pictureBox(solidBounds(solid))),
	).reduce(
		(box, [l, t, r, b]) => [Math.min(box[0], l), Math.min(box[1], t), Math.max(box[2], r), Math.max(box[3], b)],
		[Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
	);
	const side = Math.max(right - left, bottom - top) * 1.08;
	const [x, y] = [(left + right) / 2 - side / 2, (top + bottom) / 2 - side / 2];
	return [x, y, side, side].map((value) => Math.round(value * SVG_UNITS * 10) / 10).join(' ');
}

export function narrativeProps(locale: Locale): GlyphNarrativeProps {
	const say = (message: Message) => message({}, { locale });
	return {
		glyphs: INTENTION_TO_ARCHITECTURE_GLYPHS,
		path: NARRATIVE_PATH,
		chapters: NARRATIVE_CHAPTERS.map(
			(id): GlyphNarrativeChapter => ({
				id,
				title: say(CHAPTER_COPY[id].title),
				body: say(CHAPTER_COPY[id].body),
				picture: say(CHAPTER_COPY[id].picture),
			}),
		),
		copy: Object.fromEntries(
			Object.entries(COPY).map(([key, message]) => [key, say(message as Message)]),
		) as unknown as GlyphNarrativeCopy,
		viewBox: narrativeViewBox(),
		after: NARRATIVE_END,
	};
}
