import { EXPLAINED } from '#lib/explainers/explainer-address.ts';
import { classExplainer, explainerSpecimens } from '#lib/server/showcases/product-browser/index.ts';
import { readUrlState } from '#lib/state/url-state.ts';

/**
 * The explainer laboratory: the sheet of every explainer with its cost and findings, and the one
 * the address asks for (`?explain=<class>`; the generic heat pump when it asks for none).
 */
export const load = ({ url }) => ({
	specimens: explainerSpecimens(),
	explained: classExplainer(readUrlState(url.searchParams, EXPLAINED).explain ?? 'heat-pump'),
});
