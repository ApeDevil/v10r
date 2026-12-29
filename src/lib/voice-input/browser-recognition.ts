import type {
	PathAvailability,
	TranscriptionEvents,
	TranscriptionFailure,
	TranscriptionPath,
	TranscriptionSession,
} from './transcription-path.ts';

interface RecognitionOptions {
	langs: string[];
	processLocally: boolean;
}

interface Recognition {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	processLocally?: boolean;
	onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
	start: () => void;
	stop: () => void;
	abort: () => void;
}

export interface RecognitionConstructor {
	new (): Recognition;
	prototype: object;
	available?: (options: RecognitionOptions) => Promise<string>;
	install?: (options: RecognitionOptions) => Promise<boolean>;
}

const AVAILABILITY: Partial<Record<string, PathAvailability>> = {
	available: 'ready',
	downloadable: 'downloadable',
	downloading: 'downloading',
};

const FAILURES: Partial<Record<string, TranscriptionFailure>> = {
	'not-allowed': 'permission-denied',
	'audio-capture': 'no-microphone',
	'no-speech': 'no-speech',
	network: 'connection',
	'service-not-allowed': 'unavailable',
	'language-not-supported': 'unavailable',
};

export function browserTranscriptionPaths(scope: object): TranscriptionPath[] {
	const { SpeechRecognition, webkitSpeechRecognition, navigator } = scope as {
		SpeechRecognition?: RecognitionConstructor;
		webkitSpeechRecognition?: RecognitionConstructor;
		navigator?: { standalone?: boolean };
	};
	const recognition = SpeechRecognition ?? webkitSpeechRecognition;
	// WebKit bug 225298: an app added to the iOS Home Screen has the constructor and no recognition.
	const offered = navigator?.standalone ? undefined : recognition;
	return [onDevicePath(offered), browserServicePath(offered)];
}

function onDevicePath(Recognition?: RecognitionConstructor): TranscriptionPath {
	const canStayLocal =
		Recognition?.available && Recognition.install && 'processLocally' in Recognition.prototype
			? Recognition
			: undefined;
	return {
		id: 'on-device',
		audioLeavesDevice: false,
		availability: async (language) =>
			AVAILABILITY[(await canStayLocal?.available?.({ langs: [language], processLocally: true })) ?? ''] ??
			'unavailable',
		download: async (language) => (await canStayLocal?.install?.({ langs: [language], processLocally: true })) ?? false,
		start: (language, events) => transcribe(canStayLocal, { language, processLocally: true }, events),
	};
}

function browserServicePath(Recognition?: RecognitionConstructor): TranscriptionPath {
	return {
		id: 'browser-service',
		audioLeavesDevice: true,
		availability: async (language) => {
			if (!Recognition) return 'unavailable';
			if (!Recognition.available) return 'ready';
			const status = await Recognition.available({ langs: [language], processLocally: false });
			return status === 'available' ? 'ready' : 'unavailable';
		},
		start: (language, events) => transcribe(Recognition, { language, processLocally: false }, events),
	};
}

function transcribe(
	Recognition: RecognitionConstructor | undefined,
	{ language, processLocally }: { language: string; processLocally: boolean },
	events: TranscriptionEvents,
): TranscriptionSession {
	if (!Recognition) throw new Error('This browser has no speech recognition.');
	const recognition = new Recognition();
	recognition.lang = language;
	recognition.interimResults = true;
	// Chrome for Android repeats earlier words in every result of a continuous session.
	recognition.continuous = processLocally;
	if ('processLocally' in recognition) recognition.processLocally = processLocally;

	let failure: TranscriptionFailure | undefined;
	recognition.onresult = ({ results }) =>
		events.heard(
			Array.from(results, (result) => result[0].transcript.trim())
				.filter(Boolean)
				.join(' '),
		);
	recognition.onerror = ({ error }) => {
		if (error !== 'aborted') failure = FAILURES[error] ?? 'unknown';
	};
	recognition.onend = () => events.ended(failure);
	recognition.start();
	return {
		finish: () => recognition.stop(),
		abandon: () => {
			recognition.onresult = null;
			recognition.onerror = null;
			recognition.onend = null;
			recognition.abort();
		},
	};
}
