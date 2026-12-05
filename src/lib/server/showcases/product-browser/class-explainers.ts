/**
 * What a page needs to explain one product class: the explainer, how sure the class itself is,
 * and only the glyph definitions its picture needs. Asked for by the class's token in the
 * address (`#lib/explainers/explainer-address.ts`); an unknown token explains nothing.
 */
import { gzipSync } from 'node:zlib';
import { subjectOfToken } from '#lib/explainers/explainer-address.ts';
import { explainerPose } from '#lib/explainers/explainer-pose.ts';
import { translatedExplainer } from '#lib/explainers/explainer-translation.ts';
import { explainerProblems, type TechnologyExplainer } from '#lib/explainers/technology-explainer.ts';
import { type GlyphDefinition, type GlyphLevel, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { glyphsNeeded, poseOf } from '#lib/glyphs/glyph-pose.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { HEAT_PUMP_EXPLAINER_CATALOGS } from '#lib/showcases/3d/product-browser/heat-pump-explainer-catalogs.ts';
import { HEAT_PUMP_EXPLAINERS } from '#lib/showcases/3d/product-browser/heat-pump-explainers.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { type DepictionStatus, HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { HEAT_PUMP_WORKINGS } from '#lib/showcases/3d/product-browser/heat-pump-workings.ts';
import { glyphSvgMarkup } from './glyph-specimens.ts';

/** Navigation glyphs and workings together: an explainer's picture may be either. */
export const EXPLAINER_GLYPHS = glyphLibrary([...HEAT_PUMP_GLYPHS, ...HEAT_PUMP_WORKINGS]);

export interface ClassExplainer {
	explainer: TechnologyExplainer;
	depiction: DepictionStatus;
	/** The picture's glyph and what it specialises or places, nothing else. */
	glyphs: GlyphDefinition[];
}

/** The explainer for a class's token, in `locale` where a catalog has its words (English otherwise). */
export function classExplainer(token: string | null, locale = 'en'): ClassExplainer | undefined {
	if (!token) return undefined;
	const subject = subjectOfToken(token);
	const explainer = HEAT_PUMP_EXPLAINERS.find((candidate) => candidate.subject === subject);
	const productClass = HEAT_PUMP_CLASSES.find((candidate) => candidate.id === subject);
	if (!explainer || !productClass) return undefined;
	return {
		explainer: translatedExplainer(explainer, HEAT_PUMP_EXPLAINER_CATALOGS[locale]),
		depiction: productClass.depiction,
		glyphs: glyphsNeeded(EXPLAINER_GLYPHS, [explainer.picture.glyph]),
	};
}

/** One explainer laid out for review with what it costs and what does not hold in it. */
export interface ExplainerSpecimen {
	subject: string;
	title: string;
	depiction: DepictionStatus;
	glyph: string;
	level: GlyphLevel;
	/** Whether the picture shows workings (a `G4` glyph) or is the class's own navigation glyph. */
	workings: boolean;
	elements: number;
	steps: string[];
	solids: number;
	triangles: number;
	/** Compressed bytes a page that asks for this explainer receives: text, glyph definitions, and the still SVG. */
	contentBytes: number;
	glyphBytes: number;
	svgBytes: number;
	problems: string[];
}

const gzipBytes = (text: string): number => gzipSync(text, { level: 9 }).byteLength;

/** Every explainer of the hierarchy, in the hierarchy's order: the laboratory's sheet. */
export function explainerSpecimens(): ExplainerSpecimen[] {
	const findings = validateGlyphs([...HEAT_PUMP_GLYPHS, ...HEAT_PUMP_WORKINGS]);
	return HEAT_PUMP_CLASSES.flatMap((productClass) => {
		const explainer = HEAT_PUMP_EXPLAINERS.find((candidate) => candidate.subject === productClass.id);
		if (!explainer) return [];
		const glyph = explainer.picture.glyph;
		const pose = poseOf(EXPLAINER_GLYPHS, glyph);
		const level = EXPLAINER_GLYPHS.get(glyph)?.level ?? 'G1';
		const still = explainerPose(explainer, pose, {
			mode: explainer.picture.enclosure ? 'revealed' : 'assembled',
			elapsed: 0,
		});
		return [
			{
				subject: explainer.subject,
				title: explainer.title,
				depiction: productClass.depiction,
				glyph,
				level,
				workings: level === 'G4',
				elements: explainer.elements.length,
				steps: explainer.steps.map((step) => step.id),
				solids: pose.solids.length,
				triangles: triangleCount(facesOf(pose)),
				contentBytes: gzipBytes(JSON.stringify(explainer)),
				glyphBytes: gzipBytes(JSON.stringify(glyphsNeeded(EXPLAINER_GLYPHS, [glyph]))),
				svgBytes: gzipBytes(glyphSvgMarkup(still)),
				problems: [
					...explainerProblems(explainer, EXPLAINER_GLYPHS),
					...findings
						.filter((finding) => finding.glyph === glyph)
						.map((finding) => `${finding.code}: ${finding.message}`),
				],
			},
		];
	});
}
