import { error } from '@sveltejs/kit';
import { experimentSetting, ROUND_COOKIE } from '#lib/experiences/experiment-rounds.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { glyphsNeeded } from '#lib/glyphs/glyph-pose.ts';
import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);

/**
 * One address, one slice: the classes this view shows (ancestors, the class, its children) and
 * only the glyph definitions those need. The page never receives the whole hierarchy. Also the
 * experimental round this session renders under, for the page's exposure (E6).
 */
export const load = ({ params, cookies }) => {
	const classId = params.class.replace(/\/$/, '');
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) error(404, 'No such product class');
	const classes = [...view.trail, ...view.shown.filter((shown) => !view.trail.includes(shown))];
	return {
		experiment: experimentSetting(cookies.get(ROUND_COOKIE), experiencesSurfaceOn(EXPERIENCES_SURFACE)),
		classId,
		classes,
		glyphs: glyphsNeeded(
			library,
			classes.map((productClass) => productClass.glyph),
		),
	};
};
