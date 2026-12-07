/**
 * The spatial narrative "From Intention to Architecture", written into the Adaptive Spatial
 * Rendering blueprint in the build. Only `+page.server.ts` imports this.
 *
 * The narrative is a Svelte component rendered to HTML here (`svelte/server`), for the locale being
 * written, and placed ahead of the page's contents. So every chapter, every still picture and the
 * first frame are in the document before any script runs, and the doc page's own script carries
 * none of it: the page loads the narrative's script only when the document has one, and hydrates
 * it from the props written beside it.
 */
import { render } from 'svelte/server';
import GlyphNarrative, {
	type GlyphNarrativeChapter,
	type GlyphNarrativeCopy,
	type GlyphNarrativeProps,
} from '#lib/components/3d/glyphs/GlyphNarrative.svelte';
import narrativeStyles from '#lib/components/3d/glyphs/glyph-narrative.css?raw';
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

/** The blueprint page that opens with the narrative. */
export const NARRATIVE_DOC = '3d/adaptive-spatial-rendering';

/** What the narrative is placed in front of, and where its "skip" link goes. */
const AFTER = 'contents';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const COPY = {
	title: m.docs_narrative_title,
	lede: m.docs_narrative_lede,
	skip: m.docs_narrative_skip,
	chapters: m.docs_narrative_chapters,
	stage: (_: unknown, options: { locale: Locale }) =>
		m.docs_narrative_stage({ number: '{number}', count: '{count}', title: '{title}', picture: '{picture}' }, options),
	rendering: m.docs_narrative_rendering,
	auto: m.docs_narrative_auto,
	svg: m.docs_narrative_svg,
	webgl: m.docs_narrative_webgl,
	unavailable: m.docs_narrative_unavailable,
	lost: m.docs_narrative_lost,
	stills: m.docs_narrative_stills,
	moving: m.docs_narrative_moving,
	note: m.docs_narrative_note,
} satisfies Record<keyof GlyphNarrativeCopy, Message>;

const CHAPTER_COPY: Record<NarrativeChapter, Record<'title' | 'body' | 'picture', Message>> = {
	intention: {
		title: m.docs_narrative_intention_title,
		body: m.docs_narrative_intention_body,
		picture: m.docs_narrative_intention_picture,
	},
	ontology: {
		title: m.docs_narrative_ontology_title,
		body: m.docs_narrative_ontology_body,
		picture: m.docs_narrative_ontology_picture,
	},
	selection: {
		title: m.docs_narrative_selection_title,
		body: m.docs_narrative_selection_body,
		picture: m.docs_narrative_selection_picture,
	},
	composition: {
		title: m.docs_narrative_composition_title,
		body: m.docs_narrative_composition_body,
		picture: m.docs_narrative_composition_picture,
	},
	cost: {
		title: m.docs_narrative_cost_title,
		body: m.docs_narrative_cost_body,
		picture: m.docs_narrative_cost_picture,
	},
	verification: {
		title: m.docs_narrative_verification_title,
		body: m.docs_narrative_verification_body,
		picture: m.docs_narrative_verification_picture,
	},
	realization: {
		title: m.docs_narrative_realization_title,
		body: m.docs_narrative_realization_body,
		picture: m.docs_narrative_realization_picture,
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
		after: AFTER,
	};
}

/**
 * Without scripts nothing is pinned or moving: each chapter shows its own still picture and the
 * controls, which need a script, are not shown.
 */
const WITHOUT_SCRIPTS =
	'<noscript><style>[data-narrative-stage],[data-narrative-controls]{display:none!important}' +
	'[data-narrative-still]{display:block!important}[data-narrative-chapter]{min-height:0!important}</style></noscript>';

/** The narrative's styles as the page carries them: without comments or runs of white space. */
const STYLES = narrativeStyles
	.replace(/\/\*[\s\S]*?\*\//g, '')
	.replace(/\s+/g, ' ')
	.trim();

/** JSON that is safe inside a script element: nothing in it can close the element. */
const scriptJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

/** The page's HTML with the narrative in front of its contents; unchanged if it has none. */
export function withSpatialNarrative(html: string, locale: Locale): string {
	const at = html.indexOf(`<h2 id="${AFTER}"`);
	if (at < 0) return html;
	const props = narrativeProps(locale);
	const { body } = render(GlyphNarrative, { props });
	const exhibit =
		`<style>${STYLES}</style>${WITHOUT_SCRIPTS}` +
		`<script type="application/json" data-glyph-narrative-props>${scriptJson(props)}</script>` +
		`<div data-glyph-narrative-root>${body}</div>`;
	return html.slice(0, at) + exhibit + html.slice(at);
}
