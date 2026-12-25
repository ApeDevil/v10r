/** The unfold #413 measured, as a fixed list of pictures: every drawing is asked for the same ones. */
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { layoutFrame } from '#lib/glyphs/glyph-transition.ts';
import { classStage, type StageWidth, stageViewBox } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

export interface Picture {
	pose: GlyphPose;
	viewBox: string;
	/** Width over height. */
	aspect: number;
}

const FROM = 'heat-pump';
const TO = 'heat-pump/air-to-water';

export function unfoldPictures(width: StageWidth, pixels: number): (t: number) => Picture {
	const library = glyphLibrary(HEAT_PUMP_GLYPHS);
	const stageFor = (id: string) => {
		const view = classView(HEAT_PUMP_CLASSES, id);
		if (!view) throw new Error(`no class ${id}`);
		return classStage(view, library, width, { pixels });
	};
	const [from, to] = [stageFor(FROM), stageFor(TO)];
	return (t) => {
		const eased = t * t * (3 - 2 * t);
		const box = to.box.map((value, index) => from.box[index] + (value - from.box[index]) * eased) as typeof to.box;
		return { pose: layoutFrame(from.layout, to.layout, t), viewBox: stageViewBox(box), aspect: box[2] / box[3] };
	};
}
