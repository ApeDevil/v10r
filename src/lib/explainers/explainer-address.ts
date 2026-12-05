/**
 * An explainer's place in an address: which subject is being explained and what of it is on
 * show, as search params. The path stays whatever the page's own state is (a product class in
 * the browser), so opening an explanation never moves the reader within the hierarchy, and a
 * link reproduces exactly what its author saw.
 */
import { type UrlStateValues, urlParam } from '#lib/state/url-state.ts';
import { EXPLAINER_MODES } from './technology-explainer.ts';

/** The one param a server load reads: its presence is what makes a page carry an explainer. */
export const EXPLAINED = { explain: urlParam.token() };

/** What of the explainer is on show; no load reads these. */
export const EXPLAINER_SHOWN = {
	mode: urlParam.oneOf(EXPLAINER_MODES, 'revealed'),
	step: urlParam.token(64),
	element: urlParam.token(64),
	/** Held still at the stated step: what a reproducible link and a screenshot need. */
	paused: urlParam.flag(),
};
export type ExplainerShownParams = UrlStateValues<typeof EXPLAINER_SHOWN>;

/** A subject id as a search param value: path separators become dots, which ids never contain. */
export const subjectToken = (subject: string): string => subject.replaceAll('/', '.');
export const subjectOfToken = (token: string): string => token.replaceAll('.', '/');
