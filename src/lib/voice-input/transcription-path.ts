export type TranscriptionPathId = 'on-device' | 'browser-service';

export type PathAvailability = 'ready' | 'downloadable' | 'downloading' | 'unavailable';

export type TranscriptionFailure =
	| 'permission-denied'
	| 'no-microphone'
	| 'no-speech'
	| 'connection'
	| 'unavailable'
	| 'unknown';

export interface TranscriptionEvents {
	/** Everything heard since the start, replacing what was reported before. */
	heard: (transcript: string) => void;
	ended: (failure?: TranscriptionFailure) => void;
}

export interface TranscriptionSession {
	/** Stops the microphone; what was already said may still be reported before `ended`. */
	finish: () => void;
	/** Stops the microphone; nothing is reported any more. */
	abandon: () => void;
}

export interface TranscriptionPath {
	id: TranscriptionPathId;
	/** Such a path starts only after the person agreed to it. */
	audioLeavesDevice: boolean;
	availability: (language: string) => Promise<PathAvailability>;
	download?: (language: string) => Promise<boolean>;
	start: (language: string, events: TranscriptionEvents) => TranscriptionSession;
}
