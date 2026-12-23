import { getLocale } from '#lib/i18n/index.ts';
import { loadInspectorWords } from '#lib/showcases/supply/supply-inspector-catalogs.ts';

export const load = async () => {
	const locale = getLocale();
	const words = await loadInspectorWords(locale);
	return { title: words.page.documentTitle, words, inspectorLocale: locale };
};
