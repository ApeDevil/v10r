/**
 * What the glyph specimen sheet states about each glyph beyond its picture: where it comes from,
 * what it costs and whether it passes validation. Computed on the server because the transfer
 * sizes are real gzip, and so the sheet's numbers arrive with its first paint.
 */
import { gzipSync } from 'node:zlib';
import { type GlyphDefinition, type GlyphLevel, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { poseOf, resolveGlyph } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphDiagnostic, validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { GLYPH_VIEW_BOX, svgPaths } from '#lib/glyphs/svg-backend.ts';
import type { DepictionStatus, ProductClass } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

export interface GlyphSpecimen {
	id: string;
	level: GlyphLevel;
	/** The glyphs it specialises, nearest first. */
	lineage: readonly string[];
	features: { id: string; statedBy: string }[];
	/** The glyphs it places as members. */
	members: string[];
	/** The product classes that name this glyph. */
	classes: { id: string; depiction: DepictionStatus; note?: string }[];
	solids: number;
	triangles: number;
	/** Gzip bytes of the definition as JSON: what one more glyph adds to a navigation step. */
	definitionBytes: number;
	/** Gzip bytes of the glyph's server-rendered SVG. */
	svgBytes: number;
	diagnostics: GlyphDiagnostic[];
}

const gzipBytes = (text: string): number => gzipSync(text, { level: 9 }).byteLength;

/** The glyph's SVG as it leaves the server, for measuring only; `GlyphSvg` is what renders it. */
function svgMarkup(paths: ReturnType<typeof svgPaths>, viewBox: string): string {
	const body = paths
		.map(
			(path) =>
				`<path d="${path.d}" data-feature="${path.feature}" style="fill: color-mix(in srgb, var(--glyph-${path.tone}) ${path.light}%, var(--glyph-shade));"></path>`,
		)
		.join('');
	return `<svg viewBox="${viewBox}" aria-hidden="true">${body}</svg>`;
}

export function glyphSpecimens(
	definitions: readonly GlyphDefinition[],
	classes: readonly ProductClass[],
): GlyphSpecimen[] {
	const diagnostics = validateGlyphs(definitions);
	const library = glyphLibrary(definitions);
	return definitions.map((definition) => {
		const found = diagnostics.filter((diagnostic) => diagnostic.glyph === definition.id);
		const depicted = classes
			.filter((productClass) => productClass.glyph === definition.id)
			.map(({ id, depiction, note }) => ({ id, depiction, note }));
		const base = { id: definition.id, level: definition.level, classes: depicted };
		// A glyph that fails structurally cannot be posed; the sheet still lists it with its findings.
		try {
			const glyph = resolveGlyph(library, definition.id);
			const pose = poseOf(library, definition.id);
			return {
				...base,
				lineage: glyph.lineage,
				features: glyph.features.map(({ id, statedBy }) => ({ id, statedBy })),
				members: glyph.members.map((member) => member.glyph),
				solids: pose.solids.length,
				triangles: triangleCount(facesOf(pose)),
				definitionBytes: gzipBytes(JSON.stringify(definition)),
				svgBytes: gzipBytes(svgMarkup(svgPaths(pose), GLYPH_VIEW_BOX)),
				diagnostics: found,
			};
		} catch {
			return {
				...base,
				lineage: [],
				features: [],
				members: [],
				solids: 0,
				triangles: 0,
				definitionBytes: gzipBytes(JSON.stringify(definition)),
				svgBytes: 0,
				diagnostics: found,
			};
		}
	});
}
