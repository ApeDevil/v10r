import { browserTranscriptionPaths } from '#lib/voice-input/browser-recognition.ts';
import { DICTATION_LANGUAGES, dictationLanguageFor } from '#lib/voice-input/dictation-language.ts';
import { pathOffers, pathWithoutAsking } from '#lib/voice-input/path-choice.ts';
import { type SiteServiceOptions, siteServicePath } from '#lib/voice-input/site-service.ts';
import type { PathAvailability, TranscriptionPathId } from '#lib/voice-input/transcription-path.ts';
import { storedVoiceInputPreference } from '#lib/voice-input/voice-input-preference.ts';

export interface BrowserSupport {
	languages: Array<{ name: string; availability: Partial<Record<TranscriptionPathId, PathAvailability>> }>;
	/** What a press on the microphone does in the language the person dictates in. */
	next: 'device' | 'agreed' | 'ask' | 'none';
}

/** Asks the browser what it can do. Nothing here opens a microphone or starts a path. */
export async function browserSupport(
	browser: Window & SiteServiceOptions['browser'],
	siteServiceOffered: boolean,
	pageLanguage: string,
	preference = storedVoiceInputPreference(),
): Promise<BrowserSupport> {
	const paths = [
		...browserTranscriptionPaths(browser),
		siteServicePath({
			offered: () => siteServiceOffered,
			send: () => Promise.reject(new Error('Only asked.')),
			browser,
		}),
	];
	const checked = await Promise.all(
		DICTATION_LANGUAGES.map(async ({ tag, name }) => ({ tag, name, offers: await pathOffers(paths, tag) })),
	);
	const dictated = preference.language ?? dictationLanguageFor(pageLanguage);
	const offers = checked.find(({ tag }) => tag === dictated)?.offers ?? [];
	const starting = pathWithoutAsking(offers, preference.path);
	const usable = offers.some(({ availability }) => availability !== 'unavailable');
	return {
		languages: checked.map((language) => ({
			name: language.name,
			availability: Object.fromEntries(language.offers.map(({ path, availability }) => [path.id, availability])),
		})),
		next: starting ? (starting.audioLeavesDevice ? 'agreed' : 'device') : usable ? 'ask' : 'none',
	};
}
