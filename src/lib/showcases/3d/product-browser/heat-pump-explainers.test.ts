import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { explainerPose } from '#lib/explainers/explainer-pose.ts';
import { explainerTexts } from '#lib/explainers/explainer-translation.ts';
import { EXPLAINER_MODES, explainerProblems } from '#lib/explainers/technology-explainer.ts';
import { GLYPH_BUDGETS } from '#lib/glyphs/glyph-budget.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { poseOf, resolveGlyph } from '#lib/glyphs/glyph-pose.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { paintOrder } from '#lib/glyphs/isometric-projection.ts';
import { classExplainer, EXPLAINER_GLYPHS, glyphSvgMarkup } from '#lib/server/showcases/product-browser/index.ts';
import { HEAT_PUMP_EXPLAINER_CATALOGS } from './heat-pump-explainer-catalogs.ts';
import { HEAT_PUMP_EXPLAINERS } from './heat-pump-explainers.ts';
import { HEAT_PUMP_GLYPHS } from './heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from './heat-pump-taxonomy.ts';
import { HEAT_PUMP_WORKINGS } from './heat-pump-workings.ts';

const workings = glyphLibrary(HEAT_PUMP_WORKINGS);
const gzipBytes = (text: string) => gzipSync(text, { level: 9 }).byteLength;

/** What one explainer may add to a page that asked for it, compressed: its content and its picture's definitions. */
const EXPLAINER_TRANSFER_BUDGET = { contentBytes: 3072, glyphBytes: 2560, svgBytes: 6144 } as const;
/**
 * The content budget in each translated language (agreed 2026-12-05): the same words cost more
 * in German (longer) and in Russian (two bytes a Cyrillic letter, which gzip does not win back).
 */
const TRANSLATED_CONTENT_BYTES: Readonly<Record<string, number>> = { de: 3584, ru: 4352 };

describe('heat pump workings', () => {
	it('pass glyph validation without a finding, alone and beside the navigation glyphs', () => {
		expect(validateGlyphs(HEAT_PUMP_WORKINGS)).toEqual([]);
		expect(validateGlyphs([...HEAT_PUMP_GLYPHS, ...HEAT_PUMP_WORKINGS])).toEqual([]);
	});

	it('are level G4, inside its budget, with an exact paint order', () => {
		for (const definition of HEAT_PUMP_WORKINGS) {
			expect(definition.level, definition.id).toBe('G4');
			const pose = poseOf(workings, definition.id);
			expect(triangleCount(facesOf(pose)), definition.id).toBeLessThanOrEqual(GLYPH_BUDGETS.G4.triangles);
			expect(pose.solids.length, definition.id).toBeLessThanOrEqual(GLYPH_BUDGETS.G4.solids);
			expect(paintOrder(pose).unordered, definition.id).toBe(0);
		}
	});

	it('never enter the navigation family: no class is drawn as workings', () => {
		const ids = new Set(HEAT_PUMP_WORKINGS.map((definition) => definition.id));
		expect(HEAT_PUMP_CLASSES.filter((productClass) => ids.has(productClass.glyph))).toEqual([]);
		expect(HEAT_PUMP_GLYPHS.filter((definition) => definition.level === 'G4')).toEqual([]);
	});

	it('name the same element the same way in every picture', () => {
		const shared = ['evaporator', 'compressor', 'condenser', 'expansion-valve', 'suction-line', 'discharge-line'];
		for (const definition of HEAT_PUMP_WORKINGS) {
			const features = resolveGlyph(workings, definition.id).features.map((feature) => feature.id);
			expect(features, definition.id).toEqual(expect.arrayContaining(shared));
		}
	});

	it('send the refrigerant clockwise in heating mode: up from the evaporator, down into the condenser', () => {
		for (const definition of HEAT_PUMP_WORKINGS) {
			const motions = new Map(
				resolveGlyph(workings, definition.id).features.map((feature) => [feature.id, feature.motion]),
			);
			expect(motions.get('suction-flow'), definition.id).toMatchObject({ kind: 'flow', along: ['+y', '+x'] });
			expect(motions.get('discharge-flow'), definition.id).toMatchObject({ kind: 'flow', along: ['+x', '-y'] });
			expect(motions.get('liquid-flow'), definition.id).toMatchObject({ kind: 'flow', along: ['-y', '-x'] });
			expect(motions.get('expansion-flow'), definition.id).toMatchObject({ kind: 'flow', along: ['-x', '+y'] });
		}
	});
});

describe('heat pump explainers', () => {
	it('explain every product class exactly once, and nothing else', () => {
		expect(HEAT_PUMP_EXPLAINERS.map((explainer) => explainer.subject).sort()).toEqual(
			HEAT_PUMP_CLASSES.map((productClass) => productClass.id).sort(),
		);
	});

	it('are sound against the glyphs they picture', () => {
		for (const explainer of HEAT_PUMP_EXPLAINERS)
			expect(explainerProblems(explainer, EXPLAINER_GLYPHS), explainer.subject).toEqual([]);
	});

	it('carry the class’s own qualification, and claim no operating sequence for a class that is not settled alone', () => {
		for (const productClass of HEAT_PUMP_CLASSES) {
			const explainer = HEAT_PUMP_EXPLAINERS.find((candidate) => candidate.subject === productClass.id);
			expect(explainer?.qualification, productClass.id).toBe(productClass.note);
			if (productClass.depiction === 'unresolved') {
				expect(explainer?.steps, productClass.id).toEqual([]);
				expect(explainer?.elements, productClass.id).toEqual([]);
				expect(
					explainer?.sections.every((section) => section.basis === 'unresolved'),
					productClass.id,
				).toBe(true);
			}
		}
	});

	it('show workings only where the picture is a workings glyph, and the class’s own glyph otherwise', () => {
		const workingsIds = new Set(HEAT_PUMP_WORKINGS.map((definition) => definition.id));
		for (const explainer of HEAT_PUMP_EXPLAINERS) {
			const productClass = HEAT_PUMP_CLASSES.find((candidate) => candidate.id === explainer.subject);
			if (workingsIds.has(explainer.picture.glyph)) expect(explainer.steps.length, explainer.subject).toBe(4);
			else expect(explainer.picture.glyph, explainer.subject).toBe(productClass?.glyph);
		}
	});

	it('walk the heating cycle in its order, each step moving something', () => {
		for (const explainer of HEAT_PUMP_EXPLAINERS.filter((candidate) => candidate.steps.length > 0)) {
			expect(explainer.steps.map((step) => step.id)).toEqual([
				'evaporation',
				'compression',
				'condensation',
				'expansion',
			]);
			expect(explainer.sequenceTitle).toBe('Heating mode');
			for (const step of explainer.steps)
				expect(step.moving.length, `${explainer.subject} ${step.id}`).toBeGreaterThan(0);
		}
	});

	it('keep an exact paint order in every mode and step, still and at work', () => {
		for (const explainer of HEAT_PUMP_EXPLAINERS) {
			const pose = poseOf(EXPLAINER_GLYPHS, explainer.picture.glyph);
			const modes = explainer.picture.enclosure ? EXPLAINER_MODES : (['assembled'] as const);
			for (const mode of modes)
				for (const step of [undefined, ...explainer.steps.map((candidate) => candidate.id)])
					for (const elapsed of [0, 0.7, 1.9]) {
						const shown = explainerPose(explainer, pose, { mode, ...(step ? { step } : {}), elapsed });
						// A turning fan's blades overlap each other in the picture and in nothing else:
						// whatever cannot be ordered must be the fan's own.
						const fan = paintOrder({
							solids: shown.solids.filter((solid) => solid.feature.split('/').at(-1) === 'fan'),
						});
						expect(paintOrder(shown).unordered, `${explainer.subject} ${mode} ${step} ${elapsed}`).toBe(
							elapsed === 0 ? 0 : fan.unordered,
						);
					}
		}
	});

	it('stay inside the transfer budget: content, picture definitions and server-rendered SVG', () => {
		for (const explainer of HEAT_PUMP_EXPLAINERS) {
			const sent = classExplainer(explainer.subject.replaceAll('/', '.'));
			if (!sent) throw new Error(`no explainer for ${explainer.subject}`);
			for (const locale of ['en', ...Object.keys(HEAT_PUMP_EXPLAINER_CATALOGS)]) {
				const said = classExplainer(explainer.subject.replaceAll('/', '.'), locale);
				expect(gzipBytes(JSON.stringify(said?.explainer)), `${explainer.subject} (${locale})`).toBeLessThanOrEqual(
					TRANSLATED_CONTENT_BYTES[locale] ?? EXPLAINER_TRANSFER_BUDGET.contentBytes,
				);
			}
			expect(gzipBytes(JSON.stringify(sent.glyphs)), explainer.subject).toBeLessThanOrEqual(
				EXPLAINER_TRANSFER_BUDGET.glyphBytes,
			);
			const pose = poseOf(EXPLAINER_GLYPHS, explainer.picture.glyph);
			const still = explainerPose(explainer, pose, {
				mode: explainer.picture.enclosure ? 'revealed' : 'assembled',
				elapsed: 0,
			});
			expect(gzipBytes(glyphSvgMarkup(still)), explainer.subject).toBeLessThanOrEqual(
				EXPLAINER_TRANSFER_BUDGET.svgBytes,
			);
		}
	});

	it('are translated whole: each catalog has every text of every explainer and nothing else', () => {
		const texts = new Set(HEAT_PUMP_EXPLAINERS.flatMap(explainerTexts));
		for (const [locale, catalog] of Object.entries(HEAT_PUMP_EXPLAINER_CATALOGS)) {
			expect(
				Object.keys(catalog).filter((text) => !texts.has(text)),
				`${locale}: no longer needed`,
			).toEqual([]);
			expect(
				[...texts].filter((text) => !catalog[text]?.trim()),
				`${locale}: missing`,
			).toEqual([]);
		}
	});

	it('answer an unknown or malformed token with no explanation', () => {
		expect(classExplainer(null)).toBeUndefined();
		expect(classExplainer('heat-pump.nothing')).toBeUndefined();
		expect(classExplainer('heat-pump')?.explainer.subject).toBe('heat-pump');
	});

	it('cite an https reference for every statement of principle', () => {
		for (const explainer of HEAT_PUMP_EXPLAINERS) {
			if (explainer.sections.some((section) => section.basis === 'principle'))
				expect(explainer.references.length, explainer.subject).toBeGreaterThan(0);
			for (const reference of explainer.references) expect(reference.url).toMatch(/^https:\/\//);
		}
	});
});
