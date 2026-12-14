import type { LanguageData } from './runtime-store.ts';
import type { SynthesisRequest, SynthesisResponse } from './synthesis.worker.ts';
import type { VoiceConfig } from './voice-config.ts';

export const SYNTHESIS_BOUNDS = { loadMs: 60_000, speakMs: 60_000 } as const;

export interface Synthesis {
	load(
		model: Uint8Array,
		config: VoiceConfig,
		languageData: LanguageData,
		voiceUrls: string[],
	): Promise<Extract<SynthesisResponse, { kind: 'loaded' }>>;
	speak(text: string): Promise<Extract<SynthesisResponse, { kind: 'spoken' }>>;
	close(): void;
}

export class SynthesisError extends Error {
	constructor(readonly stage: Extract<SynthesisResponse, { kind: 'failed' }>['stage'] | 'timeout' | 'closed') {
		super(stage);
	}
}

export function workerSynthesis(): Synthesis {
	let worker: Worker | null = new Worker(new URL('./synthesis.worker.ts', import.meta.url), { type: 'module' });
	let settle: ((response: SynthesisResponse | null) => void) | null = null;
	worker.onmessage = (event: MessageEvent<SynthesisResponse>) => settle?.(event.data);
	worker.onerror = () => settle?.({ kind: 'failed', stage: 'runtime', message: 'worker error' });

	function ask<K extends SynthesisResponse['kind']>(
		request: SynthesisRequest,
		expected: K,
		timeoutMs: number,
		transfer: Transferable[] = [],
	): Promise<Extract<SynthesisResponse, { kind: K }>> {
		return new Promise((resolve, reject) => {
			if (!worker) return reject(new SynthesisError('closed'));
			const timer = setTimeout(() => settle?.(null), timeoutMs);
			settle = (response) => {
				clearTimeout(timer);
				settle = null;
				if (response === null) reject(new SynthesisError(worker ? 'timeout' : 'closed'));
				else if (response.kind === expected) resolve(response as Extract<SynthesisResponse, { kind: K }>);
				else reject(new SynthesisError(response.kind === 'failed' ? response.stage : 'runtime'));
			};
			worker.postMessage(request, { transfer });
		});
	}

	return {
		load(model, config, languageData, voiceUrls) {
			const whole = model.byteOffset === 0 && model.byteLength === model.buffer.byteLength;
			const buffer = (whole ? model.buffer : model.slice().buffer) as ArrayBuffer;
			return ask({ kind: 'load', model: buffer, config, languageData, voiceUrls }, 'loaded', SYNTHESIS_BOUNDS.loadMs, [
				buffer,
			]);
		},
		speak(text) {
			return ask({ kind: 'speak', text }, 'spoken', SYNTHESIS_BOUNDS.speakMs);
		},
		close() {
			worker?.terminate();
			worker = null;
			settle?.(null);
		},
	};
}

export function playSamples(samples: Float32Array, sampleRate: number, onEnded: () => void): () => void {
	const context = new AudioContext();
	const buffer = context.createBuffer(1, samples.length, sampleRate);
	buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
	const source = context.createBufferSource();
	source.buffer = buffer;
	source.connect(context.destination);
	let stopped = false;
	const stop = () => {
		if (stopped) return;
		stopped = true;
		source.onended = null;
		try {
			source.stop();
		} catch {}
		void context.close();
		onEnded();
	};
	source.onended = stop;
	source.start();
	return stop;
}
