/** The motions of the product browser and the narrative as fixed lists of pictures: both builds are asked for the same ones. */
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { narrativePose } from '#lib/glyphs/glyph-narrative.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import * as transition from '#lib/glyphs/glyph-transition.ts';
import { beatsAt, layoutInMotion, MOTION_POLICY } from '#lib/glyphs/motion-schedule.ts';
import {
	INTENTION_TO_ARCHITECTURE_GLYPHS,
	NARRATIVE_PATH,
} from '#lib/showcases/3d/adaptive-spatial-rendering/intention-to-architecture-glyphs.ts';
import {
	type ClassStage,
	classStage,
	NARROW_FROM,
	stageViewBox,
	WIDE_FROM,
} from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import type { MotionName } from './motion-page.ts';

export interface MovingPicture {
	/** What this build's page hands its SVG component: one pose, or the stage glyph by glyph. */
	pose: unknown;
	viewBox: string;
	/** Width over height. */
	aspect: number;
}

/** A revision from before the stage was drawn glyph by glyph has only the one-pose functions. */
const { layoutGlyphs = transition.layoutPose, layoutGlyphsBetween = transition.layoutFrame } = transition as Partial<
	typeof transition
> &
	Pick<typeof transition, 'layoutPose' | 'layoutFrame'>;

function stages(pixels: number) {
	const library = glyphLibrary(HEAT_PUMP_GLYPHS);
	return ['heat-pump', 'heat-pump/air-to-water'].map((id) => {
		const view = classView(HEAT_PUMP_CLASSES, id);
		if (!view) throw new Error(`no class ${id}`);
		const width = pixels >= WIDE_FROM ? 'wide' : pixels >= NARROW_FROM ? 'narrow' : 'slim';
		return classStage(view, library, width, { pixels });
	});
}

function unfold(pixels: number): (t: number) => MovingPicture {
	const [from, to] = stages(pixels);
	return (t) => {
		const eased = t * t * (3 - 2 * t);
		const box = to.box.map((value, index) => from.box[index] + (value - from.box[index]) * eased) as ClassStage['box'];
		return {
			pose: layoutGlyphsBetween(from.layout, to.layout, t),
			viewBox: stageViewBox(box),
			aspect: box[2] / box[3],
		};
	};
}

/** The first round of the stage's own motion: two glyphs, one starting after the other. */
function ambient(pixels: number): (t: number) => MovingPicture {
	const [{ layout, box, shown }] = stages(pixels);
	const keys = layout.items.filter((item) => shown.has(item.key)).map((item) => item.key);
	const starts = beatsAt(MOTION_POLICY, keys, 0).wait;
	const lasts = MOTION_POLICY.active * (1 + (MOTION_POLICY.most - 1) / MOTION_POLICY.most);
	return (t) => ({
		pose: layoutGlyphs(layoutInMotion(layout, beatsAt(MOTION_POLICY, keys, starts + t * lasts).beats, MOTION_POLICY)),
		viewBox: stageViewBox(box),
		aspect: box[2] / box[3],
	});
}

function narrative(): (t: number) => MovingPicture {
	const library = glyphLibrary(INTENTION_TO_ARCHITECTURE_GLYPHS);
	const stations = NARRATIVE_PATH.map(({ glyph, interlude }) => ({ pose: poseOf(library, glyph), interlude }));
	const last = stations.filter((station) => !station.interlude).length - 1;
	return (t) => ({ pose: narrativePose(stations, t * last), viewBox: '-120 -120 240 240', aspect: 1 });
}

export const pictureAt = (motion: MotionName, pixels: number): ((t: number) => MovingPicture) =>
	motion === 'narrative' ? narrative() : (motion === 'unfold' ? unfold : ambient)(pixels);
