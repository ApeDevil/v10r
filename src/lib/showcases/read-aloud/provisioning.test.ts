import { describe, expect, it } from 'vitest';
import {
	artifactDigest,
	ProvisioningError,
	provisionVoice,
	type StoredArtifact,
	storedVoice,
	type VoiceStore,
} from './provisioning.ts';
import { type ProvisionedVoice, THORSTEN_CC0 } from './voice-manifest.ts';

const CONFIG = {
	audio: { sample_rate: 22050 },
	espeak: { voice: 'de' },
	inference: { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 },
	phoneme_type: 'espeak',
	phoneme_id_map: { _: [0], '^': [1], $: [2], a: [3] },
	num_symbols: 256,
	num_speakers: 1,
};
const MODEL = new Uint8Array(4096).map((_, index) => index % 251);
const CONFIG_BYTES = new TextEncoder().encode(JSON.stringify(CONFIG));

async function voiceFor(model: Uint8Array): Promise<ProvisionedVoice> {
	return { ...THORSTEN_CC0, model: { ...THORSTEN_CC0.model, sha256: await artifactDigest(model) } };
}

function memoryStore(): VoiceStore & { entries: Map<string, StoredArtifact> } {
	const entries = new Map<string, StoredArtifact>();
	return {
		entries,
		read: async (url) => entries.get(url) ?? null,
		write: async (url, artifact) => void entries.set(url, artifact),
		clear: async () => {
			entries.clear();
			return true;
		},
	};
}

type Answer = { status?: number; body?: Uint8Array; url?: string; headers?: Record<string, string> };

function upstream(answers: Record<'model' | 'config', Answer>) {
	const requests: { url: string; init?: RequestInit }[] = [];
	const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		requests.push({ url, init });
		const answer = answers[url.endsWith('.json') ? 'config' : 'model'];
		const response = new Response(answer.body as Uint8Array<ArrayBuffer>, {
			status: answer.status ?? 200,
			headers: answer.headers,
		});
		Object.defineProperty(response, 'url', { value: answer.url ?? url });
		return response;
	}) as typeof fetch;
	return { fetcher, requests };
}

const run = (voice: ProvisionedVoice, answers: Record<'model' | 'config', Answer>, store = memoryStore()) => {
	const { fetcher, requests } = upstream(answers);
	const progress: number[] = [];
	const result = provisionVoice(voice, { fetch: fetcher, store }, new AbortController().signal, (step) =>
		progress.push(step.received),
	);
	return { result, requests, store, progress };
};

const failureOf = async (promise: Promise<unknown>) => {
	try {
		await promise;
	} catch (error) {
		return error instanceof ProvisioningError ? error.failure : 'other';
	}
	return 'none';
};

describe('provisionVoice', () => {
	it('fetches config then model directly, verifies the pin and keeps both with their digests', async () => {
		const voice = await voiceFor(MODEL);
		const { result, requests, store, progress } = run(voice, {
			model: { body: MODEL },
			config: { body: CONFIG_BYTES },
		});
		const provisioned = await result;
		expect(requests.map(({ url }) => url)).toEqual([voice.config.url, voice.model.url]);
		for (const { init } of requests) {
			expect(init).toMatchObject({
				credentials: 'omit',
				referrerPolicy: 'no-referrer',
				cache: 'no-store',
				mode: 'cors',
			});
			expect(init?.body).toBeUndefined();
			expect(init?.method).toBeUndefined();
		}
		expect(provisioned.transfers.map(({ host, bytes }) => [host, bytes])).toEqual([
			['huggingface.co', CONFIG_BYTES.byteLength],
			['huggingface.co', MODEL.byteLength],
		]);
		expect(provisioned.config.phonemeIdMap.a).toEqual([3]);
		expect(store.entries.get(voice.model.url)?.sha256).toBe(voice.model.sha256);
		expect(progress.at(-1)).toBe(MODEL.byteLength);
		const warm = await storedVoice(voice, store);
		expect(warm?.model).toEqual(MODEL);
	});

	it('refuses a model that does not match its pin and keeps nothing', async () => {
		const { result, store } = run(THORSTEN_CC0, { model: { body: MODEL }, config: { body: CONFIG_BYTES } });
		expect(await failureOf(result)).toBe('integrity');
		expect(store.entries.size).toBe(0);
	});

	it('names each upstream failure and keeps nothing', async () => {
		const voice = await voiceFor(MODEL);
		const cases: [Record<'model' | 'config', Answer>, string][] = [
			[{ model: { status: 429 }, config: { body: CONFIG_BYTES } }, 'rate-limited'],
			[{ model: { status: 503 }, config: { body: CONFIG_BYTES } }, 'unavailable'],
			[{ model: { body: MODEL, url: 'https://example.com/x.onnx' }, config: { body: CONFIG_BYTES } }, 'redirected'],
			[{ model: { body: MODEL }, config: { body: new Uint8Array(20_000) } }, 'too-large'],
			[
				{ model: { body: MODEL, headers: { 'content-length': '99000000' } }, config: { body: CONFIG_BYTES } },
				'too-large',
			],
			[{ model: { body: MODEL }, config: { body: new TextEncoder().encode('{"phoneme_type":"text"}') } }, 'config'],
		];
		for (const [answers, failure] of cases) {
			const { result, store } = run(voice, answers);
			expect(await failureOf(result)).toBe(failure);
			expect(store.entries.size).toBe(0);
		}
	});

	it('reports a cancelled download as cancelled', async () => {
		const voice = await voiceFor(MODEL);
		const controller = new AbortController();
		controller.abort();
		const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
			if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
			return new Response(CONFIG_BYTES);
		}) as typeof fetch;
		const store = memoryStore();
		expect(await failureOf(provisionVoice(voice, { fetch: fetcher, store }, controller.signal, () => {}))).toBe(
			'cancelled',
		);
		expect(store.entries.size).toBe(0);
	});

	it('clears what it wrote when the browser refuses to keep it', async () => {
		const voice = await voiceFor(MODEL);
		const store = memoryStore();
		store.write = async (url, artifact) => {
			store.entries.set(url, artifact);
			if (url === voice.model.url) throw new DOMException('quota', 'QuotaExceededError');
		};
		const { result } = run(voice, { model: { body: MODEL }, config: { body: CONFIG_BYTES } }, store);
		expect(await failureOf(result)).toBe('storage');
		expect(store.entries.size).toBe(0);
	});

	it('detects a kept model that no longer matches', async () => {
		const voice = await voiceFor(MODEL);
		const store = memoryStore();
		await store.write(voice.model.url, { bytes: MODEL.map((byte) => byte ^ 1), sha256: voice.model.sha256 as string });
		await store.write(voice.config.url, { bytes: CONFIG_BYTES, sha256: await artifactDigest(CONFIG_BYTES) });
		expect(await failureOf(storedVoice(voice, store))).toBe('integrity');
	});
});
