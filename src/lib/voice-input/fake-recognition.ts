import type { RecognitionConstructor } from './browser-recognition.ts';

export interface FakeRecognition {
	lang: string;
	continuous: boolean;
	processLocally?: boolean;
	calls: string[];
	hear: (...results: string[]) => void;
	fail: (error: string) => void;
	end: () => void;
}

interface FakeOptions {
	local?: string;
	remote?: string;
	install?: () => Promise<boolean>;
	/** Safari and Chrome for Android: no `processLocally`, `available` or `install`. */
	remoteOnly?: boolean;
}

export function fakeRecognition({ local = 'unavailable', remote = 'available', install, remoteOnly }: FakeOptions) {
	const started: FakeRecognition[] = [];
	const asked: Array<{ langs: string[]; processLocally: boolean }> = [];
	const installed: Array<{ langs: string[]; processLocally: boolean }> = [];
	const status = { local, remote };

	class Recognition {
		lang = '';
		continuous = false;
		interimResults = false;
		calls: string[] = [];
		onresult: ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null = null;
		onerror: ((event: { error: string }) => void) | null = null;
		onend: (() => void) | null = null;
		start() {
			this.calls.push('start');
			started.push(this);
		}
		stop() {
			this.calls.push('stop');
		}
		abort() {
			this.calls.push('abort');
		}
		hear(...results: string[]) {
			this.onresult?.({ results: results.map((transcript) => [{ transcript }]) });
		}
		fail(error: string) {
			this.onerror?.({ error });
			this.onend?.();
		}
		end() {
			this.onend?.();
		}
	}

	if (!remoteOnly) {
		Object.assign(Recognition.prototype, { processLocally: false });
		Object.assign(Recognition, {
			available: async (options: { langs: string[]; processLocally: boolean }) => {
				asked.push(options);
				return options.processLocally ? status.local : status.remote;
			},
			install: async (options: { langs: string[]; processLocally: boolean }) => {
				installed.push(options);
				const done = await (install?.() ?? Promise.resolve(true));
				if (done) status.local = 'available';
				return done;
			},
		});
	}
	return { Recognition: Recognition as unknown as RecognitionConstructor, started, asked, installed };
}
