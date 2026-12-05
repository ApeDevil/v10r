import { error } from '@sveltejs/kit';
import { experimentSetting, ROUND_COOKIE, ROUND_PARAM } from '#lib/experiences/experiment-rounds.ts';
import {
	glyphIntent,
	placedName,
	publicationPaths,
	stagePictureAlt,
} from '#lib/experiences/product-browser-publication.ts';
import { EXPLAINED } from '#lib/explainers/explainer-address.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { glyphsNeeded } from '#lib/glyphs/glyph-pose.ts';
import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { classExplainer } from '#lib/server/showcases/product-browser/index.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { readUrlState } from '#lib/state/url-state.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);

/**
 * One address, one slice: the classes this view shows (ancestors, the class, its children) and
 * only the glyph definitions those need. The page never receives the whole hierarchy. Also the
 * experimental round this request renders under, for the page's exposure (E6), and the class's
 * static publication (its pictures and markdown page) for the document head and the caption.
 *
 * An explanation travels only when the address asks for one (`?explain=<class>`): an ordinary
 * visit carries nothing of any explainer, neither its text nor its picture. It comes in the
 * reader's language where the explainers have a catalog for it.
 */
export const load = ({ params, cookies, url, locals }) => {
	const classId = params.class.replace(/\/$/, '');
	const view = classView(HEAT_PUMP_CLASSES, classId);
	if (!view) error(404, 'No such product class');
	const classes = [...view.trail, ...view.shown.filter((shown) => !view.trail.includes(shown))];
	return {
		experiment: experimentSetting(
			{ address: url.searchParams.get(ROUND_PARAM), session: cookies.get(ROUND_COOKIE) },
			experiencesSurfaceOn(EXPERIENCES_SURFACE),
		),
		publication: publicationOf(classId),
		classId,
		classes,
		glyphs: glyphsNeeded(
			library,
			classes.map((productClass) => productClass.glyph),
		),
		explained: classExplainer(readUrlState(url.searchParams, EXPLAINED).explain, locals.locale),
	};
};

/** What the document head and the caption say about this class's static publication. */
function publicationOf(classId: string) {
	const view = classView(HEAT_PUMP_CLASSES, classId);
	const paths = publicationPaths(classId);
	const intent = glyphIntent(classId);
	return {
		heading: view?.current?.label,
		description:
			classId === ''
				? 'Heat pump types (air-to-water, brine-to-water, water-to-water, monobloc, split) as functional glyphs: small technical pictures you unfold into their kinds.'
				: `${placedName(classId)}, a heat pump class drawn as a functional glyph.${intent ? ` ${intent}` : ''}`,
		stagePicture: paths.stagePicture,
		stagePictureAlt: stagePictureAlt(classId),
		markdown: paths.markdown,
	};
}

export const prerender = false;
