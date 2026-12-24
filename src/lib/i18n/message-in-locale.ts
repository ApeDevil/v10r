import { getLocale, locales } from '#lib/paraglide/runtime.js';

type Text = string | ((inputs: object) => string);

/** One compiled message from its text in each language, in the order of `locales`. */
export function messageInLocale(...texts: Text[]) {
	return (inputs: object = {}, options: { locale?: (typeof locales)[number] } = {}): string => {
		const text = texts[locales.indexOf(options.locale ?? getLocale())] ?? texts[texts.length - 1];
		return typeof text === 'string' ? text : text(inputs);
	};
}
