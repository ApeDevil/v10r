import { error } from '@sveltejs/kit';
import { EXPLAINED } from '#lib/explainers/explainer-address.ts';
import { experimentSetting, ROUND_COOKIE } from '#lib/experiences/experiment-rounds.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { glyphsNeeded } from '#lib/glyphs/glyph-pose.ts';
import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { classExplainer } from '#lib/server/showcases/product-browser/index.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';

import { readUrlState } from '#lib/state/url-state.ts';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);

/**
 * One address, one slice: the classes this view shows (ancestors, the class, its children) and
 * only the glyph definitions those need. The page never receives the whole hierarchy. Also the
 * experimental round this session renders under, for the page's exposure (E6).
 *
 * An explanation travels only when the address asks for one (`?explain=<class>`): an ordinary
 * visit carries nothing of any explainer, neither its text nor its picture. It comes in the
 * reader's language where the explainers have a catalog for it.
 */
export const load = ({ params, url, cookies, locals }) => {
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
		explained: classExplainer(readUrlState(url.searchParams, EXPLAINED).explain, locals.locale),
	};
};
