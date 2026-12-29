import { dictationLanguageFor } from './dictation-language.ts';
import { type PathOffer, pathWithoutAsking } from './path-choice.ts';
import type {
	PathAvailability,
	TranscriptionFailure,
	TranscriptionPath,
	TranscriptionPathId,
	TranscriptionSession,
} from './transcription-path.ts';
import type { VoiceInputPreference } from './voice-input-preference.ts';

export const AVAILABILITY_WAIT_MS = 4000;
export const FINISH_WAIT_MS = 4000;

export type VoiceInputState =
	| { phase: 'idle' }
	| { phase: 'checking' }
	| { phase: 'offering'; offers: PathOffer[]; downloadFailed?: boolean }
	| { phase: 'downloading' }
	| { phase: 'listening' | 'finishing'; path: TranscriptionPath }
	| { phase: 'failed'; failure: TranscriptionFailure };

export interface VoiceInputPlatform {
	paths: readonly TranscriptionPath[];
	pageLanguage: string;
	preference: { read: () => VoiceInputPreference; write: (preference: VoiceInputPreference) => void };
	claimAudio: (stop: () => void) => void;
	onstate: (state: VoiceInputState) => void;
	ontranscript: (transcript: string) => void;
}

export interface VoiceInput {
	/** The microphone button: starts, finishes a dictation, or takes back what is on offer. */
	press: () => Promise<void>;
	showOffers: () => Promise<void>;
	choosePath: (id: TranscriptionPathId) => Promise<void>;
	withdrawPath: () => Promise<void>;
	chooseLanguage: (language: string) => Promise<void>;
	finish: () => void;
	cancel: () => void;
	language: () => string;
	chosenPath: () => TranscriptionPathId | undefined;
}

export function createVoiceInput(platform: VoiceInputPlatform): VoiceInput {
	let state: VoiceInputState = { phase: 'idle' };
	let preference = platform.preference.read();
	let session: TranscriptionSession | undefined;
	let finishTimer: ReturnType<typeof setTimeout> | undefined;
	/** Replaced by every new intent, so an answer that arrives for an earlier one changes nothing. */
	let intent = {};

	const language = () => preference.language ?? dictationLanguageFor(platform.pageLanguage);

	function show(next: VoiceInputState) {
		state = next;
		platform.onstate(next);
	}

	function prefer(change: VoiceInputPreference) {
		preference = { ...preference, ...change };
		platform.preference.write(preference);
	}

	function newIntent() {
		clearTimeout(finishTimer);
		session?.abandon();
		session = undefined;
		intent = {};
		return intent;
	}

	function cancel() {
		newIntent();
		if (state.phase !== 'idle') show({ phase: 'idle' });
	}

	async function currentOffers(): Promise<PathOffer[]> {
		const wanted = language();
		return Promise.all(
			platform.paths.map(async (path) => ({ path, availability: await availabilityInTime(path, wanted) })),
		);
	}

	async function showOffers(downloadFailed = false) {
		const current = newIntent();
		if (state.phase !== 'offering') show({ phase: 'checking' });
		const offers = await currentOffers();
		if (current === intent) show({ phase: 'offering', offers, downloadFailed });
	}

	function listen(path: TranscriptionPath) {
		const current = newIntent();
		platform.claimAudio(cancel);
		show({ phase: 'listening', path });
		try {
			session = path.start(language(), {
				heard: (transcript) => {
					if (current === intent) platform.ontranscript(transcript);
				},
				recorded: () => {
					if (current === intent) awaitText();
				},
				ended: (failure) => {
					if (current !== intent) return;
					clearTimeout(finishTimer);
					session = undefined;
					show(failure ? { phase: 'failed', failure } : { phase: 'idle' });
				},
			});
		} catch {
			if (current === intent) show({ phase: 'failed', failure: 'unknown' });
		}
	}

	async function begin() {
		const current = newIntent();
		show({ phase: 'checking' });
		const offers = await currentOffers();
		if (current !== intent) return;
		const path = pathWithoutAsking(offers, preference.path);
		if (path) listen(path);
		else show({ phase: 'offering', offers });
	}

	function awaitText() {
		if (state.phase !== 'listening') return;
		const { path } = state;
		show({ phase: 'finishing', path });
		finishTimer = setTimeout(cancel, path.finishWaitMs ?? FINISH_WAIT_MS);
	}

	function finish() {
		if (state.phase !== 'listening') return;
		awaitText();
		session?.finish();
	}

	async function download(path: TranscriptionPath) {
		const current = newIntent();
		show({ phase: 'downloading' });
		const installed = await (path.download?.(language()) ?? Promise.resolve(false)).catch(() => false);
		if (current === intent) await showOffers(!installed);
	}

	async function choosePath(id: TranscriptionPathId) {
		if (state.phase !== 'offering') return;
		const offer = state.offers.find(({ path }) => path.id === id);
		if (!offer || offer.availability === 'unavailable') return;
		prefer({ path: id });
		if (offer.availability === 'ready') listen(offer.path);
		else await download(offer.path);
	}

	return {
		press: async () => {
			if (state.phase === 'listening') finish();
			else if (state.phase === 'idle' || state.phase === 'failed') await begin();
			else if (state.phase !== 'finishing') cancel();
		},
		showOffers: () => showOffers(),
		choosePath,
		withdrawPath: async () => {
			prefer({ path: undefined });
			await showOffers();
		},
		chooseLanguage: async (chosen) => {
			prefer({ language: chosen });
			await showOffers();
		},
		finish,
		cancel,
		language,
		chosenPath: () => preference.path,
	};
}

function availabilityInTime(path: TranscriptionPath, language: string): Promise<PathAvailability> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve('unavailable'), AVAILABILITY_WAIT_MS);
		path
			.availability(language)
			.catch((): PathAvailability => 'unavailable')
			.then((availability) => {
				clearTimeout(timer);
				resolve(availability);
			});
	});
}
