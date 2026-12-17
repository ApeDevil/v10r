import languageData from 'virtual:espeak-ng-data/de';
import { SYNTHESIS_BOUNDS, type Synthesis, SynthesisError } from './synthesis.ts';
import type { SynthesisRequest, SynthesisResponse } from './synthesis.worker.ts';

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
				else if (response.kind === 'failed') reject(new SynthesisError(response.stage, response.failure));
				else reject(new SynthesisError('runtime'));
			};
			worker.postMessage(request, { transfer });
		});
	}

	return {
		check() {
			return ask({ kind: 'check', languageData }, 'checked', SYNTHESIS_BOUNDS.loadMs);
		},
		prepare(voiceUrls) {
			return ask({ kind: 'prepare', languageData, voiceUrls }, 'prepared', SYNTHESIS_BOUNDS.loadMs);
		},
		load(model, config) {
			const whole = model.byteOffset === 0 && model.byteLength === model.buffer.byteLength;
			const buffer = (whole ? model.buffer : model.slice().buffer) as ArrayBuffer;
			return ask({ kind: 'load', model: buffer, config }, 'loaded', SYNTHESIS_BOUNDS.loadMs, [buffer]);
		},
		speak(text, rate) {
			return ask({ kind: 'speak', text, rate }, 'spoken', SYNTHESIS_BOUNDS.speakMs);
		},
		close() {
			worker?.terminate();
			worker = null;
			settle?.(null);
		},
	};
}
