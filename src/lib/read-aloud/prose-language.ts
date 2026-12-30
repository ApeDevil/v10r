const FUNCTION_WORDS = {
	en: 'the and is are of to that with for you it this not can be as or by from an your when if how which has have will on at',
	de: 'der die das und ist nicht ein eine einen mit für auf den dem zu von sich werden sie es im auch wird oder als wenn kann bei aus wie nur du ich sind zum zur',
};
const WORDS = Object.entries(FUNCTION_WORDS).map(([language, words]) => ({
	language,
	words: new Set(words.split(' ')),
}));

const MIN_FUNCTION_WORDS = 2;
const MIN_FUNCTION_WORD_SHARE = 0.12;
const MIN_CYRILLIC_SHARE = 0.4;
const OTHER_CYRILLIC_LANGUAGE = /[іїєґўјљњћђџѓќ]/iu;

/**
 * The content language of a text that declares none, or undefined where the text does not show it.
 * Declared languages always win: this is only for prose written while the page runs.
 */
export function proseLanguage(text: string): string | undefined {
	const letters = text.match(/\p{L}/gu)?.length ?? 0;
	const cyrillic = text.match(/\p{Script=Cyrillic}/gu)?.length ?? 0;
	if (letters && cyrillic / letters >= MIN_CYRILLIC_SHARE) return OTHER_CYRILLIC_LANGUAGE.test(text) ? undefined : 'ru';

	const spoken = text.toLowerCase().match(/\p{L}+/gu) ?? [];
	const [first, second] = WORDS.map(({ language, words }) => ({
		language,
		found: spoken.filter((word) => words.has(word)).length,
	})).sort((a, b) => b.found - a.found);
	const shown =
		first.found >= MIN_FUNCTION_WORDS &&
		first.found >= spoken.length * MIN_FUNCTION_WORD_SHARE &&
		first.found > second.found * 2;
	return shown ? first.language : undefined;
}
