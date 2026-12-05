/**
 * E4 — Interactive SVG: one functional glyph, turned and sized by parameters. The smallest
 * procedural graphic that shows what a portable experience does with a picture: the state is
 * three numbers and a name, every exposure draws it with the glyph kernel's own SVG backend
 * (`glyph-turntable-picture.ts`), and the Visual Standard's detail-by-size rule decides how much
 * of the glyph a size shows — independent of the product browser and its taxonomy.
 */
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { COMPACT_BELOW, detailAt } from '#lib/glyphs/glyph-detail.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { type ParameterState, parameterExperience } from './parameter-experience.ts';

export const GLYPH_TURNTABLE_LIBRARY = glyphLibrary(HEAT_PUMP_GLYPHS);

/** "split-outdoor-unit" → "Split outdoor unit": glyph ids are kebab-case names. */
export const glyphName = (id: string): string => {
	const text = id.replace(/-/g, ' ');
	return text.charAt(0).toUpperCase() + text.slice(1);
};

export interface GlyphTurntableResult {
	glyph: string;
	/** What the glyph is drawn to say, from its definition. */
	intent: string;
	/** The detail the size gets under the Visual Standard (compact below 72 px). */
	detail: 'compact' | 'full';
	/** The angle it is turned by, degrees. */
	yaw: number;
}

export const GLYPH_TURNTABLE_EXPERIENCE = parameterExperience<GlyphTurntableResult>({
	id: 'glyph-turntable',
	title: 'Glyph turntable (interactive SVG)',
	summary:
		'One functional glyph from the heat-pump glyph library, drawn as SVG: choose the glyph, turn it about its vertical axis and change the size it is shown at — below 72 px it is drawn with less detail, as the Functional Glyph Visual Standard says.',
	version: 1,
	path: '/showcases/experiences/glyph-turntable',
	fields: [
		{
			kind: 'choice',
			name: 'glyph',
			label: 'Glyph',
			description: 'Which glyph to draw.',
			options: HEAT_PUMP_GLYPHS.map((glyph) => ({ value: glyph.id, label: glyphName(glyph.id) })),
			initial: 'split-system',
		},
		{
			kind: 'number',
			name: 'yaw',
			label: 'Turn',
			description: 'Rotation about the vertical axis; 0 is the standard isometric view.',
			min: -90,
			max: 90,
			step: 5,
			unit: '°',
			initial: 0,
		},
		{
			kind: 'number',
			name: 'size',
			label: 'Size',
			description: `The side the glyph is shown at. Below ${COMPACT_BELOW} px the compact detail level applies.`,
			min: 32,
			max: 320,
			step: 8,
			unit: 'px',
			initial: 240,
		},
	],
	result: (state: ParameterState) => ({
		glyph: String(state.glyph),
		intent: GLYPH_TURNTABLE_LIBRARY.get(String(state.glyph))?.intent ?? '',
		detail: detailAt(Number(state.size)),
		yaw: Number(state.yaw),
	}),
	describeResult: (result) => [
		`${glyphName(result.glyph)}: ${result.intent}`,
		`Drawn at ${result.detail} detail, turned ${result.yaw}°.`,
	],
});
