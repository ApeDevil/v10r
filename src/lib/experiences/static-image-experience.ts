/**
 * E1 — Static image: the floor of the progression. One fixed picture with a text alternative and
 * nothing to change: the state is empty, the only action reads it. It shows what every exposure
 * can do with an experience that is only something to look at — the website shows it, a reader
 * gets its description and structured data, an MCP host gets the picture URL and the same text.
 */
import { GLYPH_TURNTABLE_LIBRARY, glyphName } from './glyph-turntable-experience.ts';
import { parameterExperience } from './parameter-experience.ts';

/** The glyph the image shows. */
export const STATIC_IMAGE_GLYPH = 'heat-pump';

export interface StaticImageResult {
	glyph: string;
	/** The text alternative: what the picture shows, for a reader who cannot see it. */
	alt: string;
}

export const STATIC_IMAGE_EXPERIENCE = parameterExperience<StaticImageResult>({
	id: 'static-image',
	title: 'Static image (a functional glyph)',
	summary:
		'A single picture with nothing to change: the generic heat-pump glyph, drawn by the v10r glyph kernel. The baseline every other experience adds interaction to.',
	version: 1,
	path: '/showcases/experiences/static-image',
	fields: [],
	result: () => ({
		glyph: STATIC_IMAGE_GLYPH,
		alt: `${glyphName(STATIC_IMAGE_GLYPH)} glyph: ${GLYPH_TURNTABLE_LIBRARY.get(STATIC_IMAGE_GLYPH)?.intent ?? ''}`,
	}),
	describeResult: (result) => [result.alt],
});
