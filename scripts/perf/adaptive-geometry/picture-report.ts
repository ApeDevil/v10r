/**
 * What the adaptive geometry changes in the picture and how much of it there is to draw: exact numbers
 * from the glyph kernel, the same on every machine.
 *
 *   node --experimental-strip-types scripts/perf/adaptive-geometry/picture-report.ts [--json]
 */
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { featureAt } from '#lib/glyphs/glyph-picking.ts';
import type { GlyphPose, PoseSolid } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphSvgPath, SVG_UNITS, svgPaths } from '#lib/glyphs/svg-backend.ts';
import { outlineOf } from './cylinder-sides.ts';
import { areaOf, distanceToLine, outlineDistance, pictureOutline } from './outline-error.ts';
import { ARMS, type Arm, drawnBy, SCENE_NAMES, type Scene, sceneOf, VIEWS, type ViewName } from './scenes.ts';

/** Straight on, and turned as far as a reader may drag the WebGL picture. */
const TURNS = [0, 0.5];
const PICK_STEP = 7;
/** Sides that stand in for a circle: 0.01 px from one at the largest radius here. */
const ROUND = 128;
/** Bytes a vertex takes in the WebGL buffers: three floats of place and four of colour. */
const VERTEX_BYTES = 28;

const momentsOf = (scene: Scene, count: number) => Array.from({ length: count + 1 }, (_, index) => index / count);
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const asRound = (solid: PoseSolid): PoseSolid => ({ ...solid, shape: 'prism', profile: outlineOf(ROUND) });

function amounts(scene: Scene, arm: Arm) {
	const draw = drawnBy(arm, scene);
	const totals = { faces: 0, triangles: 0, paths: 0, pathCharacters: 0, vertexBytes: 0 };
	let pathsMade = 0;
	let sidesChanged = 0;
	let before: Map<string, GlyphSvgPath> | undefined;
	const sides = new Map<string, number>();
	for (let frame = 0; frame <= scene.frames; frame++) {
		const pose = draw(scene.poseAt(frame / scene.frames));
		const faces = facesOf(pose);
		const paths = svgPaths(pose);
		totals.faces += faces.length;
		totals.triangles += triangleCount(faces);
		totals.paths += paths.length;
		totals.pathCharacters += paths.reduce((sum, path) => sum + path.d.length, 0);
		totals.vertexBytes += triangleCount(faces) * 3 * VERTEX_BYTES;
		const now = new Map(paths.map((path) => [path.key, path]));
		if (before) for (const key of now.keys()) if (!before.has(key)) pathsMade++;
		before = now;
		for (const solid of pose.solids) {
			if (!solid.profile) continue;
			const known = sides.get(solid.key);
			if (known !== undefined && known !== solid.profile.length) sidesChanged++;
			sides.set(solid.key, solid.profile.length);
		}
	}
	const each = Object.fromEntries(
		Object.entries(totals).map(([name, total]) => [name, Math.round(total / (scene.frames + 1))]),
	);
	return { ...each, 'paths made': pathsMade, 'sides changed': sidesChanged };
}

function outlines(scene: Scene, arm: Arm) {
	const draw = drawnBy(arm, scene);
	const result = { furthest: 0, 'full from round': 0, 'arm from round': 0, 'least area': 1, cylinders: 0, over: 0 };
	for (const t of momentsOf(scene, scene.frames)) {
		const full = scene.poseAt(t);
		const drawn = draw(full);
		full.solids.forEach((solid, index) => {
			if (solid.shape !== 'cylinder') return;
			for (const turn of TURNS) {
				const [own, other, circle] = [solid, drawn.solids[index], asRound(solid)].map((at) =>
					pictureOutline(at, scene.pixelsPerCell, turn),
				);
				const distance = outlineDistance(own, other);
				result.cylinders++;
				if (distance > 0.5) result.over++;
				result.furthest = Math.max(result.furthest, distance);
				result['full from round'] = Math.max(result['full from round'], outlineDistance(own, circle));
				result['arm from round'] = Math.max(result['arm from round'], outlineDistance(other, circle));
				result['least area'] = Math.min(result['least area'], areaOf(other) / areaOf(own));
			}
		});
	}
	return Object.fromEntries(Object.entries(result).map(([name, value]) => [name, round(value, 3)]));
}

/** Every pick on a grid over the picture, and the middle of every cylinder, against the full geometry. */
function picks(scene: Scene, arm: Arm) {
	const draw = drawnBy(arm, scene);
	const result = { asked: 0, different: 0, 'furthest from an outline': 0, 'middles asked': 0, 'middles different': 0 };
	const scale = SVG_UNITS / scene.pixelsPerCell;
	/** The product's own answer, asked only of the solids whose picture reaches the point: no other can be hit. */
	const picker = (pose: GlyphPose, turn: number) => {
		const boxes = pose.solids.map((solid) => {
			const outline = pictureOutline(solid, scene.pixelsPerCell, turn);
			const [xs, ys] = [0, 1].map((axis) => outline.map((point) => point[axis]));
			return { solid, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
		});
		return ([x, y]: readonly [number, number]) => {
			const reached = boxes.filter(
				(box) => x >= box.left - 1 && x <= box.right + 1 && y >= box.top - 1 && y <= box.bottom + 1,
			);
			return featureAt({ solids: reached.map(({ solid }) => solid) }, [x * scale, y * scale], turn);
		};
	};
	for (const t of scene.rests)
		for (const turn of TURNS) {
			const full = scene.poseAt(t);
			const [pickFull, pickDrawn] = [picker(full, turn), picker(draw(full), turn)];
			const [left, top, width, height] = scene
				.viewBoxAt(t)
				.split(' ')
				.map((value) => Number(value) / scale);
			const all = full.solids
				.filter((solid) => solid.shape === 'cylinder')
				.map((solid) => pictureOutline(solid, scene.pixelsPerCell, turn));
			for (let x = left + PICK_STEP / 2; x < left + width; x += PICK_STEP)
				for (let y = top + PICK_STEP / 2; y < top + height; y += PICK_STEP) {
					result.asked++;
					if (pickFull([x, y]) === pickDrawn([x, y])) continue;
					result.different++;
					const nearest = Math.min(...all.map((outline) => distanceToLine([x, y], outline)));
					result['furthest from an outline'] = Math.max(result['furthest from an outline'], nearest);
				}
			for (const outline of all) {
				const middle = [0, 1].map((axis) => outline.reduce((sum, point) => sum + point[axis], 0) / outline.length) as [
					number,
					number,
				];
				result['middles asked']++;
				if (pickFull(middle) !== pickDrawn(middle)) result['middles different']++;
			}
		}
	return Object.fromEntries(Object.entries(result).map(([name, value]) => [name, round(value, 3)]));
}

const ONLY = process.argv[process.argv.indexOf('--views') + 1]?.split(',');
const report: Record<string, Record<string, unknown>> = { amounts: {}, outlines: {}, picks: {}, sides: {} };
for (const view of Object.keys(VIEWS) as ViewName[]) {
	if (process.argv.includes('--views') && !ONLY?.includes(view)) continue;
	for (const name of SCENE_NAMES) {
		const scene = sceneOf(name, view);
		for (const arm of ARMS) {
			const row = `${name} · ${view} · ${arm}`;
			report.amounts[row] = amounts(scene, arm);
			if (arm === 'full') continue;
			report.outlines[row] = outlines(scene, arm);
			if (arm !== 'adaptive-held') report.picks[row] = picks(scene, arm);
		}
		for (const t of name === 'unfold' ? [0, 1] : []) {
			const counts: Record<string, number> = {};
			for (const solid of drawnBy('adaptive', scene)(scene.poseAt(t)).solids)
				if (scene.poseAt(t).solids.find(({ key }) => key === solid.key)?.shape === 'cylinder')
					counts[`${solid.profile?.length} sides`] = (counts[`${solid.profile?.length} sides`] ?? 0) + 1;
			report.sides[`${name} · ${view} · at ${t}`] = counts;
		}
	}
}

if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, '\t'));
else
	for (const [name, rows] of Object.entries(report)) {
		console.log(name);
		console.table(rows);
	}
