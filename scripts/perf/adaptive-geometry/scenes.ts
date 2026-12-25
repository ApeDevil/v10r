/** The scenes of `spatial-frame.md` as poses at fixed views, so every arm draws exactly the same moments. */
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { narrativePose } from '#lib/glyphs/glyph-narrative.ts';
import { type GlyphPose, poseOf, solidBounds } from '#lib/glyphs/glyph-pose.ts';
import { layoutFrame, layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { pictureBox } from '#lib/glyphs/isometric-projection.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import {
	INTENTION_TO_ARCHITECTURE_GLYPHS,
	NARRATIVE_PATH,
} from '#lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts';
import {
	type ClassStage,
	classStage,
	type StageWidth,
	stageViewBox,
} from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { type SidesOf, bySize, heldBySize, withSides } from './cylinder-sides.ts';

export interface View {
	/** The picture's width in CSS pixels. */
	width: number;
	stage: StageWidth;
	/** The narrative's square picture, in CSS pixels. */
	narrative: number;
}

export const VIEWS = {
	desktop: { width: 1100, stage: 'wide', narrative: 448 },
	'mid-phone': { width: 380, stage: 'narrow', narrative: 329 },
	'low-phone': { width: 328, stage: 'narrow', narrative: 288 },
} as const satisfies Record<string, View>;
export type ViewName = keyof typeof VIEWS;

export const SCENE_NAMES = ['unfold', 'narrative'] as const;
export type SceneName = (typeof SCENE_NAMES)[number];

export interface Scene {
	poseAt: (t: number) => GlyphPose;
	viewBoxAt: (t: number) => string;
	width: number;
	/** CSS pixels per unit of the glyphs' own space. */
	pixelsPerCell: number;
	/** One pass through the motion at 60 frames a second. */
	frames: number;
	/** Moments that stand still when the reader stops. */
	rests: readonly number[];
}

const UNFOLD_FRAMES = 34;
const NARRATIVE_FRAMES = 120;

function unfold({ width, stage }: View): Scene {
	const library = glyphLibrary(HEAT_PUMP_GLYPHS);
	const stageOf = (id: string): ClassStage => {
		const view = classView(HEAT_PUMP_CLASSES, id);
		if (!view) throw new Error(`no class ${id}`);
		return classStage(view, library, stage, { pixels: width });
	};
	const [from, to] = [stageOf('heat-pump'), stageOf('heat-pump/air-to-water')];
	return {
		poseAt: (t) => (t <= 0 ? layoutPose(from.layout) : layoutFrame(from.layout, to.layout, t)),
		viewBoxAt: (t) => {
			const eased = t * t * (3 - 2 * t);
			return stageViewBox(
				to.box.map((value, index) => from.box[index] + (value - from.box[index]) * eased) as ClassStage['box'],
			);
		},
		width,
		pixelsPerCell: width / to.box[2],
		frames: UNFOLD_FRAMES,
		rests: [0, 1],
	};
}

function narrative({ narrative: width }: View): Scene {
	const library = glyphLibrary(INTENTION_TO_ARCHITECTURE_GLYPHS);
	const stations = NARRATIVE_PATH.map(({ glyph, interlude }) => ({ pose: poseOf(library, glyph), interlude }));
	const boxes = stations.flatMap(({ pose }) => pose.solids.map((solid) => pictureBox(solidBounds(solid))));
	const [left, top] = [0, 1].map((side) => Math.min(...boxes.map((box) => box[side])));
	const [right, bottom] = [2, 3].map((side) => Math.max(...boxes.map((box) => box[side])));
	const side = Math.max(right - left, bottom - top) * 1.08;
	const viewBox = [(left + right - side) / 2, (top + bottom - side) / 2, side, side]
		.map((value) => Math.round(value * SVG_UNITS * 10) / 10)
		.join(' ');
	const last = stations.filter((station) => !station.interlude).length - 1;
	return {
		poseAt: (t) => narrativePose(stations, t * last),
		viewBoxAt: () => viewBox,
		width,
		pixelsPerCell: width / side,
		frames: NARRATIVE_FRAMES,
		rests: Array.from({ length: last + 1 }, (_, chapter) => chapter / last),
	};
}

export const sceneOf = (name: SceneName, view: ViewName): Scene =>
	name === 'unfold' ? unfold(VIEWS[view]) : narrative(VIEWS[view]);

export const ARMS = ['full', 'full-as-prisms', 'eight-sides', 'adaptive', 'adaptive-held'] as const;
export type Arm = (typeof ARMS)[number];

/**
 * How an arm draws one run of a scene. `full` is the product's own pose; `full-as-prisms` is the same
 * picture through the trial's code, so the trial's own cost can be told from what it saves.
 */
export function drawnBy(arm: Arm, scene: Scene): (pose: GlyphPose) => GlyphPose {
	if (arm === 'full') return (pose) => pose;
	const sides: SidesOf = {
		'full-as-prisms': () => 16,
		'eight-sides': () => 8,
		adaptive: bySize(scene.pixelsPerCell),
		'adaptive-held': heldBySize(scene.pixelsPerCell),
	}[arm];
	return (pose) => withSides(pose, sides);
}
