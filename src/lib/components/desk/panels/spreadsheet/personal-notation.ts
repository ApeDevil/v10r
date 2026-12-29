import { type CellNotation, cellNotation } from '#lib/desk/cell-notation.ts';
import { baseLocale, getLocale } from '#lib/paraglide/runtime.js';

/**
 * How this person writes numbers: as in the language they chose here, or as their browser says while
 * the site is in its first language, which nobody has to choose.
 */
export function personalNotation(): CellNotation {
	const chosen = getLocale();
	if (typeof navigator === 'undefined') return cellNotation(chosen);
	const own = navigator.languages.find((language) => language.split('-')[0] === chosen);
	return cellNotation(chosen === baseLocale ? navigator.language : (own ?? chosen));
}
