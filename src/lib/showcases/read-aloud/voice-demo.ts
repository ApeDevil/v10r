import {
	type ArtifactProgress,
	type ArtifactTransfer,
	ProvisioningError,
	type ProvisioningFailure,
	provisionVoice,
	storedVoice,
} from './provisioning.ts';
import { checkCorrespondingSources } from './source-availability.ts';
import { playSamples, type Synthesis, SynthesisError } from './synthesis.ts';
import type { RuntimeReport } from './synthesis.worker.ts';
import { type ProvisionedVoice, RUNTIME_FILE_MAX } from './voice-manifest.ts';
import { cacheVoiceStore, hasStoredVoice } from './voice-store.ts';

export type DemoPhase =
	| 'closed'
	| 'offer'
	| 'declined'
	| 'checking'
	| 'downloading'
	| 'loading'
	| 'ready'
	| 'speaking'
	| 'deleted'
	| 'failed';

export type DemoFailure = ProvisioningFailure | 'unsupported' | 'runtime' | 'synthesis' | 'corrupted';

export interface DemoMeasures {
	transfers: ArtifactTransfer[];
	runtime: RuntimeReport[];
	verifyMs: number | null;
	storageReadMs: number | null;
	runtimeMs: number | null;
	sessionMs: number | null;
	start: 'cold' | 'warm' | null;
	phonemizeMs: number | null;
	inferenceMs: number | null;
	audioSeconds: number | null;
	storageBytes: number | null;
	heapBytes: number | null;
}

export interface DemoState {
	phase: DemoPhase;
	stored: boolean;
	progress: ArtifactProgress | null;
	failure: DemoFailure | null;
	measures: DemoMeasures;
}

export type SpeechEnd = 'ended' | 'stopped' | 'failed';

export interface VoiceDemo {
	readonly state: DemoState;
	open(): Promise<void>;
	decline(): void;
	provision(): Promise<void>;
	cancel(): void;
	/** Speak `text` at `rate` (1 is the voice's own pace); settles when playback ends, is stopped or fails. */
	speak(text: string, rate?: number): Promise<SpeechEnd>;
	stop(): void;
	remove(): Promise<void>;
	close(): void;
}

const EMPTY_MEASURES: DemoMeasures = {
	transfers: [],
	runtime: [],
	verifyMs: null,
	storageReadMs: null,
	runtimeMs: null,
	sessionMs: null,
	start: null,
	phonemizeMs: null,
	inferenceMs: null,
	audioSeconds: null,
	storageBytes: null,
	heapBytes: null,
};

export function supportsProvisionedVoice(): boolean {
	return (
		typeof caches !== 'undefined' &&
		typeof Worker !== 'undefined' &&
		typeof WebAssembly !== 'undefined' &&
		typeof AudioContext !== 'undefined' &&
		typeof crypto?.subtle !== 'undefined'
	);
}

async function storageBytes(): Promise<number | null> {
	try {
		return (await navigator.storage?.estimate())?.usage ?? null;
	} catch {
		return null;
	}
}

export function storageNeeded(voice: ProvisionedVoice): number {
	return (
		voice.model.bytes.max + voice.config.bytes.max + Object.values(RUNTIME_FILE_MAX).reduce((sum, max) => sum + max, 0)
	);
}

async function roomFor(bytes: number): Promise<boolean> {
	try {
		const estimate = await navigator.storage?.estimate();
		if (!estimate?.quota) return true;
		return estimate.quota - (estimate.usage ?? 0) >= bytes;
	} catch {
		return true;
	}
}

function heapBytes(): number | null {
	const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
	return memory?.usedJSHeapSize ?? null;
}

export function createVoiceDemo(
	voice: ProvisionedVoice,
	onChange: (state: DemoState) => void,
	provisioningOpen: () => boolean,
	openSynthesis: () => Promise<Synthesis | null>,
): VoiceDemo {
	const state: DemoState = {
		phase: 'closed',
		stored: false,
		progress: null,
		failure: null,
		measures: { ...EMPTY_MEASURES },
	};
	let download: AbortController | null = null;
	let synthesis: Synthesis | null = null;
	let stopPlayback: (() => void) | null = null;

	const phase = (): DemoPhase => state.phase;
	const set = (patch: Partial<DemoState>) => {
		Object.assign(state, patch);
		onChange({ ...state, measures: { ...state.measures } });
	};
	const measure = (patch: Partial<DemoMeasures>) => set({ measures: { ...state.measures, ...patch } });
	const fail = (failure: DemoFailure) => {
		synthesis?.close();
		synthesis = null;
		set({ phase: 'failed', failure, progress: null });
	};
	const failureOf = (error: unknown): DemoFailure => {
		if (error instanceof ProvisioningError) return error.failure;
		if (error instanceof SynthesisError) return error.failure ?? (error.stage === 'session' ? 'corrupted' : 'runtime');
		return 'unavailable';
	};

	async function opened(): Promise<Synthesis> {
		synthesis ??= await openSynthesis();
		if (!synthesis) throw new SynthesisError('closed');
		return synthesis;
	}

	async function prepare() {
		const running = await opened();
		const prepared = await running.prepare([voice.model.url, voice.config.url]);
		measure({ runtimeMs: prepared.runtimeMs, runtime: prepared.runtime });
		return running;
	}

	async function start(model: Uint8Array, config: Parameters<Synthesis['load']>[1], start: 'cold' | 'warm') {
		set({ phase: 'loading' });
		try {
			const running = await prepare();
			const loaded = await running.load(model, config);
			measure({ sessionMs: loaded.sessionMs, start });
			set({ phase: 'ready', stored: true });
		} catch (error) {
			fail(failureOf(error));
		}
	}

	return {
		state,
		async open() {
			if (!supportsProvisionedVoice()) return set({ phase: 'failed', failure: 'unsupported' });
			const stored = await hasStoredVoice(caches, [voice.model.url, voice.config.url]).catch(() => false);
			if (!stored) return set({ phase: 'offer', stored: false, failure: null });
			set({ stored: true });
			const store = cacheVoiceStore(caches);
			const started = performance.now();
			try {
				const artifacts = await storedVoice(voice, store);
				if (!artifacts) return set({ phase: 'offer', stored: false });
				measure({ storageReadMs: performance.now() - started, verifyMs: artifacts.verifyMs });
				await start(artifacts.model, artifacts.config, 'warm');
			} catch {
				await store.clear().catch(() => false);
				set({ stored: false });
				fail('corrupted');
			}
		},
		decline() {
			set({ phase: 'declined', failure: null });
		},
		async provision() {
			if (!provisioningOpen() || state.phase === 'checking' || state.phase === 'downloading') return;
			if (!(await roomFor(storageNeeded(voice)))) return fail('storage');
			download = new AbortController();
			const signal = download.signal;
			set({ phase: 'checking', failure: null, progress: null, measures: { ...EMPTY_MEASURES } });
			try {
				await checkCorrespondingSources(fetch.bind(globalThis), signal);
				await (await opened()).check();
				if (signal.aborted) throw new ProvisioningError('cancelled');
				set({ phase: 'downloading' });
				const artifacts = await provisionVoice(
					voice,
					{ fetch: fetch.bind(globalThis), store: cacheVoiceStore(caches) },
					signal,
					(progress) => set({ progress }),
				);
				download = null;
				measure({ transfers: artifacts.transfers, verifyMs: artifacts.verifyMs, storageBytes: await storageBytes() });
				set({ progress: null });
				await start(artifacts.model, artifacts.config, 'cold');
			} catch (error) {
				download = null;
				fail(failureOf(error));
			}
		},
		cancel() {
			download?.abort();
		},
		async speak(text, rate = 1) {
			if (!synthesis || state.phase !== 'ready') return 'failed';
			set({ phase: 'speaking' });
			try {
				const spoken = await synthesis.speak(text, rate);
				measure({
					phonemizeMs: spoken.phonemizeMs,
					inferenceMs: spoken.inferenceMs,
					audioSeconds: spoken.audio.length / voice.sampleRate,
					heapBytes: heapBytes(),
				});
				if (phase() !== 'speaking') return 'stopped';
				return await new Promise<SpeechEnd>((resolve) => {
					stopPlayback = playSamples(spoken.audio, voice.sampleRate, () => {
						stopPlayback = null;
						if (phase() !== 'speaking') return resolve('stopped');
						set({ phase: 'ready' });
						resolve('ended');
					});
				});
			} catch {
				if (phase() !== 'speaking') return 'stopped';
				fail('synthesis');
				return 'failed';
			}
		},
		stop() {
			if (state.phase === 'speaking') set({ phase: 'ready' });
			stopPlayback?.();
		},
		async remove() {
			if (state.phase === 'speaking') state.phase = 'deleted';
			stopPlayback?.();
			download?.abort();
			synthesis?.close();
			synthesis = null;
			await cacheVoiceStore(caches)
				.clear()
				.catch(() => false);
			set({
				phase: 'deleted',
				stored: false,
				failure: null,
				progress: null,
				measures: { ...EMPTY_MEASURES, storageBytes: await storageBytes() },
			});
		},
		close() {
			state.phase = 'closed';
			stopPlayback?.();
			download?.abort();
			synthesis?.close();
			synthesis = null;
			set({ progress: null });
		},
	};
}
