import { error } from '@sveltejs/kit';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { glyphsNeeded } from '#lib/glyphs/glyph-pose.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);

/**
 * One address, one slice: the classes this view shows (ancestors, the class, its children) and
 * only the glyph definitions those need. The page never receives the whole hierarchy.
 */
export const load = ({ params }) => {
	const classId = params.class.replace(/\/$/, '');
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) error(404, 'No such product class');
	const classes = [...view.trail, ...view.shown.filter((shown) => !view.trail.includes(shown))];
	return {
		classId,
		classes,
		glyphs: glyphsNeeded(
			library,
			classes.map((productClass) => productClass.glyph),
		),
	};
};
