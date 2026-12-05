import { EXPLAINED } from '#lib/explainers/explainer-address.ts';
import { classExplainer, explainerSpecimens, glyphSpecimens } from '#lib/server/showcases/product-browser/index.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { readUrlState } from '#lib/state/url-state.ts';

// Glyph definitions and classes travel as data, not as code: they are content, a few hundred
// bytes a glyph, and the page's script holds only the kernel that draws whatever arrives.
// The Technology explainers section lists every explainer, and shows the one the address asks for
// (`?explain=<class>`); like the browser, it sends that explainer's content only then.
export const load = ({ url, locals }) => ({
	glyphs: HEAT_PUMP_GLYPHS,
	classes: HEAT_PUMP_CLASSES,
	specimens: glyphSpecimens(HEAT_PUMP_GLYPHS, HEAT_PUMP_CLASSES),
	explainers: explainerSpecimens(),
	explained: classExplainer(readUrlState(url.searchParams, EXPLAINED).explain, locals.locale),
});

export const prerender = false;
