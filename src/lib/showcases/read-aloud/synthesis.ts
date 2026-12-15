import type { RuntimeFailure, SynthesisResponse } from './synthesis.worker.ts';
import type { VoiceConfig } from './voice-config.ts';

export const SYNTHESIS_BOUNDS = { loadMs: 60_000, speakMs: 60_000 } as const;

export interface Synthesis {
	check(): Promise<Extract<SynthesisResponse, { kind: 'checked' }>>;
	prepare(voiceUrls: string[]): Promise<Extract<SynthesisResponse, { kind: 'prepared' }>>;
	load(model: Uint8Array, config: VoiceConfig): Promise<Extract<SynthesisResponse, { kind: 'loaded' }>>;
	speak(text: string): Promise<Extract<SynthesisResponse, { kind: 'spoken' }>>;
	close(): void;
}

export class SynthesisError extends Error {
	constructor(
		readonly stage: Extract<SynthesisResponse, { kind: 'failed' }>['stage'] | 'timeout' | 'closed',
		readonly failure?: RuntimeFailure,
	) {
		super(stage);
	}
}

export async function releasedSynthesis(): Promise<Synthesis | null> {
	if (!PROVISIONING_RELEASED) return null;
	return (await import('./worker-synthesis.ts')).workerSynthesis();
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
