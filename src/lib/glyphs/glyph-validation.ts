/**
 * What must hold for a set of glyph definitions, as data: every finding is a `GlyphDiagnostic`
 * with a fixed code, never a thrown error. The gate test runs this over every library in the
 * repo; the specimen sheet shows the same list beside the glyph it concerns.
 */

import { GLYPH_BUDGETS } from './glyph-budget.ts';
import {
	GLYPH_CELL,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphLibrary,
	glyphLibrary,
	type ProfilePoint,
	solidExtent,
} from './glyph-definition.ts';
import { facesOf, triangleCount } from './glyph-faces.ts';
import {
	liesInside,
	lineageOf,
	type PoseBounds,
	type PoseSolid,
	poseOf,
	resolveGlyph,
	solidBounds,
} from './glyph-pose.ts';
import { boundsIntersect, GLYPH_FRAME, pictureBox } from './isometric-projection.ts';

export type GlyphDiagnosticCode =
	| 'invalid-id'
	| 'duplicate-id'
	| 'missing-reference'
	| 'cyclic-reference'
	| 'invalid-dimension'
	| 'outside-cell'
	| 'outside-frame'
	| 'solids-intersect'
	| 'not-inside'
	| 'invalid-motion'
	| 'over-budget';

export interface GlyphDiagnostic {
	code: GlyphDiagnosticCode;
	/** The glyph the finding is about. */
	glyph: string;
	message: string;
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Slack for arithmetic on tenths: a solid flush with its cell is inside it. */
const FLUSH = 1e-9;

const duplicates = (ids: readonly string[]): string[] => [
	...new Set(ids.filter((id, index) => ids.indexOf(id) !== index)),
];

/** A prism's outline must be convex and counter-clockwise, or its faces would point inwards. */
function convexOutline(outline: readonly ProfilePoint[]): boolean {
	if (outline.length < 3) return false;
	if (!outline.every((point) => point.every((value) => Number.isFinite(value) && Math.abs(value) <= 1 + FLUSH)))
		return false;
	return outline.every(([u, v], index) => {
		const [u1, v1] = outline[(index + 1) % outline.length];
		const [u2, v2] = outline[(index + 2) % outline.length];
		return (u1 - u) * (v2 - v1) - (v1 - v) * (u2 - u1) > FLUSH;
	});
}

function statedProblems(definition: GlyphDefinition): string[] {
	const problems: string[] = [];
	const positive = (value: number) => Number.isFinite(value) && value > 0;
	for (const feature of definition.features ?? []) {
		for (const solid of feature.solids) {
			if (!solidExtent(solid).every(positive) || !solid.at.every(Number.isFinite))
				problems.push(`solid "${feature.id}/${solid.id}" has a size or place that is not a positive, finite number`);
		}
	}
	for (const feature of definition.features ?? []) {
		for (const solid of feature.solids) {
			if (solid.shape === 'prism' && !convexOutline(solid.profile))
				problems.push(
					`solid "${feature.id}/${solid.id}" has an outline that is not convex, counter-clockwise and within its size`,
				);
		}
	}
	for (const member of definition.members ?? []) {
		if (!positive(member.scale ?? 1) || !member.at.every(Number.isFinite))
			problems.push(`member "${member.id}" has a scale or place that is not a positive, finite number`);
	}
	return problems;
}

/**
 * A motion must be one its feature's solids can perform and stay what every other rule assumes:
 * a turned solid is axis-aligned only if it lies along the axis it turns about, and a flow shares
 * its solids out evenly among its headings.
 */
function motionProblems(definition: GlyphDefinition): string[] {
	const problems: string[] = [];
	const positive = (value: number) => Number.isFinite(value) && value > 0;
	for (const feature of definition.features ?? []) {
		const motion = feature.motion;
		if (!motion) continue;
		const say = (what: string) => problems.push(`feature "${feature.id}" ${what}`);
		if (!positive(motion.period)) say('has a motion whose period is not a positive number of seconds');
		if (motion.kind === 'rotate') {
			if (feature.solids.some((solid) => solid.shape === 'box' || solid.axis !== motion.axis))
				say(`rotates about ${motion.axis}, but not all its solids are prisms or cylinders along ${motion.axis}`);
			if (motion.fold !== undefined && (!Number.isInteger(motion.fold) || motion.fold < 1))
				say('has a fold that is not a whole number of repeats per turn');
		} else if (motion.kind === 'flow') {
			if (motion.along.length === 0 || feature.solids.length % motion.along.length !== 0)
				say(
					`flows along ${motion.along.length} headings, which do not share its ${feature.solids.length} solids evenly`,
				);
			if (!positive(motion.travel)) say('has a flow that travels no distance');
		} else if (!(motion.depth > 0 && motion.depth <= 1)) {
			say('has a pulse whose depth is not between 0 and 1');
		}
	}
	return problems;
}

function duplicateIds(definition: GlyphDefinition): string[] {
	const features: readonly GlyphFeature[] = definition.features ?? [];
	return [
		...duplicates(features.map((feature) => feature.id)).map((id) => `feature "${id}" is stated twice`),
		...features.flatMap((feature) =>
			duplicates(feature.solids.map((solid) => solid.id)).map((id) => `solid "${feature.id}/${id}" is stated twice`),
		),
		...duplicates((definition.members ?? []).map((member) => member.id)).map((id) => `member "${id}" is stated twice`),
	];
}

/** Whether `id` reaches itself through the glyphs it places as members. */
function membershipCycle(library: GlyphLibrary, id: string, seen: readonly string[] = []): boolean {
	if (seen.includes(id)) return true;
	const lineage = [id, ...lineageOf(library, id)];
	return lineage.some((glyphId) =>
		(library.get(glyphId)?.members ?? []).some(
			(member) => library.has(member.glyph) && membershipCycle(library, member.glyph, [...seen, id]),
		),
	);
}

function referenceProblems(library: GlyphLibrary, definition: GlyphDefinition): GlyphDiagnostic[] {
	const found: GlyphDiagnostic[] = [];
	const report = (code: GlyphDiagnosticCode, message: string) => found.push({ code, glyph: definition.id, message });
	if (definition.from && !library.has(definition.from))
		report('missing-reference', `specialises "${definition.from}", which is not defined`);
	for (const member of definition.members ?? [])
		if (!library.has(member.glyph))
			report('missing-reference', `member "${member.id}" places "${member.glyph}", which is not defined`);
	if (found.length > 0) return found;
	try {
		const lineage = lineageOf(library, definition.id);
		if (lineage.some((ancestor) => referenceProblems(library, library.get(ancestor) as GlyphDefinition).length > 0))
			return [
				{ code: 'missing-reference', glyph: definition.id, message: 'a glyph it specialises has a broken reference' },
			];
		if (membershipCycle(library, definition.id)) report('cyclic-reference', 'is a member of itself');
		const inherited = definition.from
			? resolveGlyph(library, definition.from).features.map((feature) => feature.id)
			: [];
		for (const id of definition.without ?? [])
			if (!inherited.includes(id)) report('missing-reference', `drops feature "${id}", which it does not inherit`);
	} catch (error) {
		report('cyclic-reference', error instanceof Error ? error.message : String(error));
	}
	return found;
}

/** Whether `solid` says it lies inside `holder`'s feature and does, flush faces included. */
const held = (
	solids: readonly PoseSolid[],
	solid: PoseSolid,
	bounds: PoseBounds,
	holder: PoseSolid,
	around: PoseBounds,
): boolean =>
	liesInside(solids, solid, holder.feature) &&
	[0, 1, 2].every(
		(axis) => bounds.min[axis] >= around.min[axis] - FLUSH && bounds.max[axis] <= around.max[axis] + FLUSH,
	);

function poseProblems(library: GlyphLibrary, definition: GlyphDefinition): GlyphDiagnostic[] {
	const found: GlyphDiagnostic[] = [];
	const report = (code: GlyphDiagnosticCode, message: string) => found.push({ code, glyph: definition.id, message });
	const glyph = resolveGlyph(library, definition.id);
	const pose = poseOf(library, definition.id);
	const bounds = pose.solids.map(solidBounds);
	const half = GLYPH_CELL.map((size) => size / 2 + FLUSH);
	const frame = GLYPH_FRAME / 2 + FLUSH;
	pose.solids.forEach((solid, index) => {
		if ([0, 1, 2].some((axis) => bounds[index].min[axis] < -half[axis] || bounds[index].max[axis] > half[axis]))
			report('outside-cell', `solid "${solid.key}" leaves the cell`);
		if (pictureBox(bounds[index]).some((edge) => Math.abs(edge) > frame))
			report('outside-frame', `solid "${solid.key}" is drawn outside the picture frame`);
		for (let other = index + 1; other < bounds.length; other++)
			if (
				boundsIntersect(bounds[index], bounds[other]) &&
				!held(pose.solids, solid, bounds[index], pose.solids[other], bounds[other]) &&
				!held(pose.solids, pose.solids[other], bounds[other], solid, bounds[index])
			)
				report('solids-intersect', `solids "${solid.key}" and "${pose.solids[other].key}" pass through each other`);
		if (
			solid.inside !== undefined &&
			!pose.solids.some(
				(holder, at) => holder.feature === solid.inside && held(pose.solids, solid, bounds[index], holder, bounds[at]),
			)
		)
			report('not-inside', `solid "${solid.key}" is not wholly inside a solid of "${solid.inside}"`);
	});
	const budget = GLYPH_BUDGETS[glyph.level];
	const triangles = triangleCount(facesOf(pose));
	if (triangles > budget.triangles)
		report('over-budget', `${triangles} triangles, ${glyph.level} allows ${budget.triangles}`);
	if (pose.solids.length > budget.solids)
		report('over-budget', `${pose.solids.length} solids, ${glyph.level} allows ${budget.solids}`);
	return found;
}

/**
 * Every finding in `definitions`, sorted by glyph, then code, then message. A glyph with a
 * broken reference or dimension is not posed, so its geometry findings wait until that is fixed.
 */
export function validateGlyphs(definitions: readonly GlyphDefinition[]): GlyphDiagnostic[] {
	const found: GlyphDiagnostic[] = [];
	const ids = definitions.map((definition) => definition.id);
	for (const id of duplicates(ids)) found.push({ code: 'duplicate-id', glyph: id, message: 'is defined twice' });
	const library = glyphLibrary(definitions);
	const broken = new Set<string>();
	for (const definition of library.values()) {
		const structural: GlyphDiagnostic[] = [
			...(KEBAB.test(definition.id)
				? []
				: [{ code: 'invalid-id' as const, glyph: definition.id, message: 'id is not kebab-case' }]),
			...duplicateIds(definition).map((message) => ({ code: 'duplicate-id' as const, glyph: definition.id, message })),
			...statedProblems(definition).map((message) => ({
				code: 'invalid-dimension' as const,
				glyph: definition.id,
				message,
			})),
			...motionProblems(definition).map((message) => ({
				code: 'invalid-motion' as const,
				glyph: definition.id,
				message,
			})),
			...referenceProblems(library, definition),
		];
		if (structural.length > 0) broken.add(definition.id);
		found.push(...structural);
	}
	const dependsOnBroken = (id: string): boolean => {
		if (broken.has(id)) return true;
		return [id, ...lineageOf(library, id)].some(
			(glyphId) =>
				broken.has(glyphId) || (library.get(glyphId)?.members ?? []).some((member) => dependsOnBroken(member.glyph)),
		);
	};
	for (const definition of library.values())
		if (!dependsOnBroken(definition.id)) found.push(...poseProblems(library, definition));
	return found.sort(
		(a, b) => a.glyph.localeCompare(b.glyph) || a.code.localeCompare(b.code) || a.message.localeCompare(b.message),
	);
}
