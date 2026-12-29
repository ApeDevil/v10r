/** The regional tags are the ones Chrome lists for recognition on the device. */
export const DICTATION_LANGUAGES = [
	{ tag: 'en-US', name: 'English' },
	{ tag: 'de-DE', name: 'Deutsch' },
	{ tag: 'ru-RU', name: 'Русский' },
] as const;

export function isDictationLanguage(tag: unknown): tag is string {
	return DICTATION_LANGUAGES.some((language) => language.tag === tag);
}

export function dictationLanguageFor(pageLanguage: string): string {
	const primary = pageLanguage.toLowerCase().split('-')[0];
	return DICTATION_LANGUAGES.find(({ tag }) => tag.startsWith(`${primary}-`))?.tag ?? DICTATION_LANGUAGES[0].tag;
}
