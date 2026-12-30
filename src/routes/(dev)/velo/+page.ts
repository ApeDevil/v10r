import { isLocale } from '#lib/i18n/index.ts';
import { loadVeloWords } from '#lib/showcases/3d/velo/velo-talks.ts';

export const ssr = false;

export const load = async ({ url }) => {
	const asked = url.searchParams.get('language');
	return { words: await loadVeloWords(isLocale(asked) ? asked : 'en') };
};
