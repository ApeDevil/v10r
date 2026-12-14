import {
	type ArtifactProgress,
	type ArtifactTransfer,
	ProvisioningError,
	type ProvisioningFailure,
	provisionVoice,
	storedVoice,
} from './provisioning.ts';
import { playSamples, type Synthesis, SynthesisError, workerSynthesis } from './synthesis.ts';
import type { ProvisionedVoice } from './voice-manifest.ts';
import { cacheVoiceStore, hasStoredVoice } from './voice-store.ts';

export type DemoPhase =
	| 'closed'
	| 'offer'
	| 'declined'
	| 'downloading'
	| 'loading'
	| 'ready'
	| 'speaking'
	| 'deleted'
	| 'failed';

export type DemoFailure = ProvisioningFailure | 'unsupported' | 'runtime' | 'synthesis' | 'corrupted';

export interface DemoMeasures {
	transfers: ArtifactTransfer[];
	runtimeAssets: { name: string; bytes: number }[];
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

export interface VoiceDemo {
	readonly state: DemoState;
	open(): Promise<void>;
	decline(): void;
	provision(): Promise<void>;
	cancel(): void;
	speak(text: string): Promise<void>;
	stop(): void;
	remove(): Promise<void>;
	close(): void;
}

const EMPTY_MEASURES: DemoMeasures = {
	transfers: [],
	runtimeAssets: [],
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

const RUNTIME_ASSET = /(ort-wasm|piper_phonemize|espeak-ng-data|synthesis\.worker)/;

export function supportsProvisionedVoice(): boolean {
	return (
		typeof caches !== 'undefined' &&
		typeof Worker !== 'undefined' &&
		typeof WebAssembly !== 'undefined' &&
		typeof AudioContext !== 'undefined' &&
		typeof crypto?.subtle !== 'undefined'
	);
}

function runtimeAssets(): DemoMeasures['runtimeAssets'] {
	return performance
		.getEntriesByType('resource')
		.filter((entry) => RUNTIME_ASSET.test(entry.name))
		.map((entry) => {
			const resource = entry as PerformanceResourceTiming;
			return { name: new URL(resource.name).pathname.split('/').pop() ?? '', bytes: resource.encodedBodySize };
		});
}

async function storageBytes(): Promise<number | null> {
	try {
		return (await navigator.storage?.estimate())?.usage ?? null;
	} catch {
		return null;
	}
}

function heapBytes(): number | null {
	const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
	return memory?.usedJSHeapSize ?? null;
}

export function createVoiceDemo(
	voice: ProvisionedVoice,
	espeakDataUrl: string,
	onChange: (state: DemoState) => void,
	released: boolean,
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

	async function start(model: Uint8Array, config: Parameters<Synthesis['load']>[1], start: 'cold' | 'warm') {
		set({ phase: 'loading' });
		synthesis = workerSynthesis();
		try {
			const loaded = await synthesis.load(model, config, espeakDataUrl);
			measure({ runtimeMs: loaded.runtimeMs, sessionMs: loaded.sessionMs, start, runtimeAssets: runtimeAssets() });
			set({ phase: 'ready', stored: true });
		} catch (error) {
			fail(error instanceof SynthesisError && error.stage === 'session' ? 'corrupted' : 'runtime');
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
			if (!released || state.phase === 'downloading') return;
			download = new AbortController();
			set({ phase: 'downloading', failure: null, progress: null, measures: { ...EMPTY_MEASURES } });
			try {
				const artifacts = await provisionVoice(
					voice,
					{ fetch: fetch.bind(globalThis), store: cacheVoiceStore(caches) },
					download.signal,
					(progress) => set({ progress }),
				);
				download = null;
				measure({ transfers: artifacts.transfers, verifyMs: artifacts.verifyMs, storageBytes: await storageBytes() });
				set({ progress: null });
				await start(artifacts.model, artifacts.config, 'cold');
			} catch (error) {
				download = null;
				fail(error instanceof ProvisioningError ? error.failure : 'unavailable');
			}
		},
		cancel() {
			download?.abort();
		},
		async speak(text) {
			if (!synthesis || state.phase !== 'ready') return;
			set({ phase: 'speaking' });
			try {
				const spoken = await synthesis.speak(text);
				measure({
					phonemizeMs: spoken.phonemizeMs,
					inferenceMs: spoken.inferenceMs,
					audioSeconds: spoken.audio.length / voice.sampleRate,
					heapBytes: heapBytes(),
				});
				if (phase() !== 'speaking') return;
				stopPlayback = playSamples(spoken.audio, voice.sampleRate, () => {
					stopPlayback = null;
					if (phase() === 'speaking') set({ phase: 'ready' });
				});
			} catch {
				fail('synthesis');
			}
		},
		stop() {
			stopPlayback?.();
			if (state.phase === 'speaking') set({ phase: 'ready' });
		},
		async remove() {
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
			stopPlayback?.();
			download?.abort();
			synthesis?.close();
			synthesis = null;
		},
	};
}
