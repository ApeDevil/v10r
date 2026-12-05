/**
 * What a technology explainer is, as data: the detailed explanation a reader opens from a
 * navigation glyph when they want to understand a technology, not merely recognise it.
 *
 * An explainer is its own thing with its own identity and names what it relates to by id:
 * - the **subject** it explains (for the product browser, a product class), which stays the
 *   identity of the place in the hierarchy and knows nothing about its explainer;
 * - its **picture**, a glyph (`#lib/glyphs/`): the class's own glyph, or a `G4` glyph showing the
 *   workings inside a housing. The navigation glyph never carries educational content;
 * - its **elements**: the technical things a reader would name (a compressor), each made of
 *   features of the picture. One element id is used by the picture, the operating sequence and
 *   the text, so the three cannot name different things;
 * - its **operating sequence**: ordered steps, each naming the elements at work and the features
 *   whose motion shows it;
 * - its **sections** of prose, each stating on what **basis** it is said;
 * - its **references**.
 *
 * Framework-free and domain-free: nothing here knows heat pumps, Svelte, SVG or WebGL.
 */
import type { GlyphLibrary, GlyphTint, GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { resolveGlyph } from '#lib/glyphs/glyph-pose.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/**
 * How a picture with an enclosure is shown: closed as it stands in a room, with the enclosure
 * see-through, with the enclosure see-through and its elements cut through (where the picture
 * authors a section of them), or with its elements moved apart.
 */
export const EXPLAINER_MODES = ['assembled', 'revealed', 'sectioned', 'exploded'] as const;
export type ExplainerMode = (typeof EXPLAINER_MODES)[number];

/**
 * On what basis a section is said, so that an illustration is never read as a measurement:
 * - `principle`: a physical or technical principle, checked against the references;
 * - `simplification`: true in kind, simplified for the picture (proportions, positions, speed);
 * - `common`: a common configuration, not the only one;
 * - `varies`: differs by manufacturer or product;
 * - `unresolved`: the meaning of the subject itself is not established, so little is claimed.
 */
export const EXPLANATION_BASES = ['principle', 'simplification', 'common', 'varies', 'unresolved'] as const;
export type ExplanationBasis = (typeof EXPLANATION_BASES)[number];

export interface ExplainerElement {
	/** Kebab-case, unique in its explainer; the same id wherever the same thing is meant. */
	id: string;
	label: string;
	/** One or two sentences: what it is and what it does here. */
	description: string;
	/** The features of the picture that draw it. */
	features: readonly string[];
	/** Where it goes in the exploded mode, in the picture's cell units; it stays when absent. */
	apart?: Vec3;
}

/**
 * The state of a working medium (a refrigerant) as a reader needs it, qualitatively: no figure is
 * implied. Two pressure levels, four temperatures in order, three phases.
 */
export const MEDIUM_PRESSURES = ['low', 'high'] as const;
export const MEDIUM_TEMPERATURES = ['cold', 'cool', 'warm', 'hot'] as const;
export const MEDIUM_PHASES = ['mixture', 'vapour', 'liquid'] as const;
export interface MediumCondition {
	pressure: (typeof MEDIUM_PRESSURES)[number];
	temperature: (typeof MEDIUM_TEMPERATURES)[number];
	phase: (typeof MEDIUM_PHASES)[number];
}

export interface OperatingStep {
	id: string;
	title: string;
	text: string;
	/** The elements at work in this step. */
	elements: readonly string[];
	/** The features whose motion shows the step. */
	moving: readonly string[];
	/** How the working medium changes in this step, when the step changes it. */
	medium?: { from: MediumCondition; to: MediumCondition };
}

/**
 * A drawing convention the picture uses, with what it stands for: shown beside the picture so a
 * colour is never read as a fact about the thing. `tint` mixes a second tone in, as solids do.
 */
export interface ExplainerConvention {
	tone: GlyphTone;
	tint?: GlyphTint;
	label: string;
}

export interface ExplainerSection {
	heading: string;
	paragraphs: readonly string[];
	basis: ExplanationBasis;
}

export interface ExplainerReference {
	title: string;
	publisher: string;
	url: string;
}

export interface ExplainerPicture {
	glyph: string;
	/**
	 * The features that enclose the workings (a housing). Solids stated `inside` one of them are
	 * what the revealed mode reveals; a picture without an enclosure has one mode only.
	 */
	enclosure?: readonly string[];
	/**
	 * The features that can be shown cut through. Solids stated `inside` one of them are its
	 * section, authored as part of the picture: hidden until the sectioned mode, which sets the
	 * feature itself aside and shows its section in its place. (Not `sections`: those are the
	 * explainer's prose.)
	 */
	cut?: readonly string[];
}

export interface TechnologyExplainer {
	/** What it explains: the id of its subject, as the subject's own hierarchy spells it. */
	subject: string;
	title: string;
	/** Two or three sentences a reader gets before anything else has loaded. */
	summary: string;
	picture: ExplainerPicture;
	elements: readonly ExplainerElement[];
	/** The operating sequence; empty when the subject has no operation of its own to show. */
	steps: readonly OperatingStep[];
	/** What the sequence shows as a whole (an operating mode), stated so no other is implied. */
	sequenceTitle?: string;
	sections: readonly ExplainerSection[];
	/** The picture's drawing conventions; none when it uses only the tones' plain meanings. */
	conventions?: readonly ExplainerConvention[];
	/** What about the subject itself is assumed or unclear; shown before the explanation. */
	qualification?: string;
	references: readonly ExplainerReference[];
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const repeated = (ids: readonly string[]): string[] => [
	...new Set(ids.filter((id, index) => ids.indexOf(id) !== index)),
];

/**
 * Everything that does not hold between an explainer and the glyph library its picture comes
 * from, as sentences; empty when it is sound. An explainer that passes names only features its
 * picture has, moves only features that can move, and uses each element id for one thing.
 */
export function explainerProblems(explainer: TechnologyExplainer, library: GlyphLibrary): string[] {
	const problems: string[] = [];
	if (!library.has(explainer.picture.glyph)) return [`picture glyph "${explainer.picture.glyph}" is not defined`];
	const glyph = resolveGlyph(library, explainer.picture.glyph);
	const features = new Map(glyph.features.map((feature) => [feature.id, feature]));
	const elementIds = explainer.elements.map((element) => element.id);
	for (const id of [...elementIds, ...explainer.steps.map((step) => step.id)])
		if (!KEBAB.test(id)) problems.push(`id "${id}" is not kebab-case`);
	for (const id of repeated(elementIds)) problems.push(`element "${id}" is stated twice`);
	for (const id of repeated(explainer.steps.map((step) => step.id))) problems.push(`step "${id}" is stated twice`);
	for (const id of explainer.picture.enclosure ?? [])
		if (!features.has(id)) problems.push(`enclosure names feature "${id}", which the picture does not have`);
	for (const id of explainer.picture.cut ?? [])
		if (!features.has(id)) problems.push(`cut names feature "${id}", which the picture does not have`);
	if (explainer.picture.cut?.length && !explainer.picture.enclosure?.length)
		problems.push('names features to cut but has no enclosure, so it has no modes to show them in');
	const drawn = explainer.elements.flatMap((element) => element.features);
	for (const id of repeated(drawn)) problems.push(`feature "${id}" belongs to two elements`);
	for (const element of explainer.elements) {
		if (element.features.length === 0) problems.push(`element "${element.id}" is drawn by no feature`);
		for (const id of element.features)
			if (!features.has(id))
				problems.push(`element "${element.id}" names feature "${id}", which the picture does not have`);
	}
	for (const step of explainer.steps) {
		if (step.elements.length === 0) problems.push(`step "${step.id}" names no element at work`);
		for (const id of step.elements)
			if (!elementIds.includes(id)) problems.push(`step "${step.id}" names element "${id}", which is not stated`);
		for (const id of step.moving)
			if (!features.get(id)?.motion) problems.push(`step "${step.id}" moves feature "${id}", which has no motion`);
	}
	explainer.steps.forEach((step, index) => {
		const next = explainer.steps[(index + 1) % explainer.steps.length];
		if (step.medium && next.medium && JSON.stringify(step.medium.to) !== JSON.stringify(next.medium.from))
			problems.push(`step "${next.id}" does not begin in the state step "${step.id}" ends in`);
	});
	if (explainer.steps.length > 0 && !explainer.sequenceTitle)
		problems.push('has an operating sequence that does not say which operation it shows');
	if (explainer.references.length === 0 && explainer.sections.some((section) => section.basis === 'principle'))
		problems.push('states a principle without a reference');
	for (const reference of explainer.references)
		if (!reference.url.startsWith('https://')) problems.push(`reference "${reference.title}" has no https address`);
	return problems;
}
