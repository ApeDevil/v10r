import createPiperPhonemize from '@diffusionstudio/piper-wasm/build/piper_phonemize.js';
import phonemizerWasmUrl from '@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url';
import runtimeWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import * as ort from 'onnxruntime-web/wasm';
import { ProvisioningError, type ProvisioningFailure } from './provisioning.ts';
import { keepOnly, type LanguageData, type RuntimeFile, runtimeFile, runtimeFileAvailable } from './runtime-store.ts';
import { MAX_PHONEME_IDS, MAX_TEXT_CHARS, phonemeIds, sentences, type VoiceConfig } from './voice-config.ts';
import { RUNTIME_FILE_MAX } from './voice-manifest.ts';

export type RuntimeFailure = Extract<ProvisioningFailure, 'runtime-removed' | 'runtime-blocked'>;

export type SynthesisRequest =
	| { kind: 'check'; languageData: LanguageData }
	| { kind: 'prepare'; languageData: LanguageData; voiceUrls: string[] }
	| { kind: 'load'; model: ArrayBuffer; config: VoiceConfig }
	| { kind: 'speak'; text: string; rate?: number };

export type SynthesisResponse =
	| { kind: 'checked' }
	| { kind: 'prepared'; runtimeMs: number; runtime: RuntimeReport[] }
	| { kind: 'loaded'; sessionMs: number }
	| { kind: 'spoken'; audio: Float32Array; phonemizeMs: number; inferenceMs: number; ids: number }
	| {
			kind: 'failed';
			stage: 'runtime' | 'session' | 'phonemize' | 'inference';
			message: string;
			failure?: RuntimeFailure;
	  };

export interface RuntimeReport {
	name: string;
	transferredBytes: number;
	kept: boolean;
}

interface PhonemizerOutput {
	phonemes?: string[] | string[][];
}

interface Phonemizer {
	callMain(args: string[]): void;
}

const SENTENCE_PAUSE_S = 0.25;
let config: VoiceConfig | null = null;
let session: ort.InferenceSession | null = null;
let phonemizer: Phonemizer | null = null;
let pending: ((output: PhonemizerOutput) => void) | null = null;

function post(response: SynthesisResponse, transfer: Transferable[] = []) {
	self.postMessage(response, { transfer });
}

function runtimeFailure(error: unknown): RuntimeFailure | undefined {
	if (!(error instanceof ProvisioningError)) return undefined;
	return error.failure === 'runtime-removed' || error.failure === 'runtime-blocked' ? error.failure : undefined;
}

function runtimeFiles(languageData: LanguageData): RuntimeFile[] {
	return [
		{ name: 'ONNX Runtime', url: runtimeWasmUrl, maxBytes: RUNTIME_FILE_MAX.runtime },
		{ name: 'Phonemizer', url: phonemizerWasmUrl, maxBytes: RUNTIME_FILE_MAX.phonemizer },
		{ name: 'eSpeak NG (de)', url: languageData.url, maxBytes: languageData.bytes },
	];
}

async function check(request: Extract<SynthesisRequest, { kind: 'check' }>) {
	try {
		for (const file of runtimeFiles(request.languageData)) await runtimeFileAvailable(caches, fetch.bind(self), file);
	} catch (error) {
		post({ kind: 'failed', stage: 'runtime', message: String(error), failure: runtimeFailure(error) });
		return;
	}
	post({ kind: 'checked' });
}

async function prepare(request: Extract<SynthesisRequest, { kind: 'prepare' }>) {
	const started = performance.now();
	const files = runtimeFiles(request.languageData);
	let report: RuntimeReport[];
	try {
		await keepOnly(caches, [...files.map((file) => file.url), ...request.voiceUrls], self.location.href);
		const [runtime, phonemizerWasm, language] = await Promise.all(
			files.map((file) => runtimeFile(caches, fetch.bind(self), file)),
		);
		report = [runtime, phonemizerWasm, language].map(({ name, transferredBytes, kept }) => ({
			name,
			transferredBytes,
			kept,
		}));
		ort.env.wasm.numThreads = 1;
		ort.env.wasm.proxy = false;
		ort.env.wasm.wasmBinary = runtime.bytes;
		phonemizer = (await createPiperPhonemize({
			print: (line: string) => {
				const resolve = pending;
				pending = null;
				resolve?.(JSON.parse(line) as PhonemizerOutput);
			},
			printErr: () => {},
			wasmBinary: phonemizerWasm.bytes,
			getPreloadedPackage: () => language.bytes.slice().buffer,
		})) as Phonemizer;
	} catch (error) {
		post({ kind: 'failed', stage: 'runtime', message: String(error), failure: runtimeFailure(error) });
		return;
	}
	post({ kind: 'prepared', runtimeMs: performance.now() - started, runtime: report });
}

async function load(request: Extract<SynthesisRequest, { kind: 'load' }>) {
	const started = performance.now();
	try {
		session = await ort.InferenceSession.create(new Uint8Array(request.model), {
			executionProviders: ['wasm'],
			graphOptimizationLevel: 'all',
		});
		config = request.config;
	} catch (error) {
		post({ kind: 'failed', stage: 'session', message: String(error) });
		return;
	}
	post({ kind: 'loaded', sessionMs: performance.now() - started });
}

function phonemize(text: string, voice: string): Promise<string[]> {
	return new Promise((resolve, reject) => {
		if (!phonemizer) return reject(new Error('no phonemizer'));
		pending = (output) => resolve((output.phonemes ?? []).flat());
		try {
			phonemizer.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
		} catch (error) {
			pending = null;
			reject(error);
		}
	});
}

async function speak(text: string, rate = 1) {
	if (!session || !config) {
		post({ kind: 'failed', stage: 'session', message: 'not loaded' });
		return;
	}
	let phonemizeMs = 0;
	let inferenceMs = 0;
	let ids = 0;
	const pieces: Float32Array[] = [];
	const pause = new Float32Array(Math.round(config.sampleRate * SENTENCE_PAUSE_S));
	for (const sentence of sentences(text.slice(0, MAX_TEXT_CHARS), config.espeakVoice)) {
		const started = performance.now();
		let sentenceIds: number[];
		try {
			sentenceIds = phonemeIds(await phonemize(sentence, config.espeakVoice), config.phonemeIdMap);
			if (sentenceIds.length === 0 || sentenceIds.length > MAX_PHONEME_IDS) throw new Error('phoneme bound');
		} catch (error) {
			post({ kind: 'failed', stage: 'phonemize', message: String(error) });
			return;
		}
		const inferred = performance.now();
		phonemizeMs += inferred - started;
		try {
			const output = await session.run({
				input: new ort.Tensor('int64', BigInt64Array.from(sentenceIds, BigInt), [1, sentenceIds.length]),
				input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(sentenceIds.length)]), [1]),
				scales: new ort.Tensor(
					'float32',
					Float32Array.from([config.noiseScale, config.lengthScale / Math.min(Math.max(rate, 0.5), 2), config.noiseW]),
					[3],
				),
			});
			pieces.push(output.output.data as Float32Array, pause);
		} catch (error) {
			post({ kind: 'failed', stage: 'inference', message: String(error) });
			return;
		}
		inferenceMs += performance.now() - inferred;
		ids += sentenceIds.length;
	}
	const audio = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
	let offset = 0;
	for (const piece of pieces) {
		audio.set(piece, offset);
		offset += piece.length;
	}
	post({ kind: 'spoken', audio, phonemizeMs, inferenceMs, ids }, [audio.buffer]);
}

self.onmessage = (event: MessageEvent<SynthesisRequest>) => {
	const request = event.data;
	if (request.kind === 'check') void check(request);
	else if (request.kind === 'prepare') void prepare(request);
	else if (request.kind === 'load') void load(request);
	else void speak(request.text, request.rate);
};
