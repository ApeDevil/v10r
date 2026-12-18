import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const PAGE = '/showcases/read-aloud';
const VOICE_CACHE = 'v10r-provisioned-voice-v1';
const MODEL_URL =
	'https://huggingface.co/Thorsten-Voice/Piper-Thorsten-CC0/resolve/ea07559a7ffa08b446227ddd59f71bc22d919493/onnx/de_DE-thorsten_cc0-medium.onnx';
const CONFIG = JSON.stringify({
	audio: { sample_rate: 22050 },
	espeak: { voice: 'de' },
	inference: { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 },
	phoneme_type: 'espeak',
	phoneme_id_map: { _: [0], '^': [1], $: [2], a: [3] },
	num_symbols: 256,
	num_speakers: 1,
});

const SOURCE_CHECKS = [
	'https://api.github.com/repos/wide-video/piper-phonemize/git/commits/cfff8e52ebaea37c7e953ae2d06b174acb827ac4',
	'https://api.github.com/repos/rhasspy/espeak-ng/git/commits/0f65aa301e0d6bae5e172cc74197d32a6182200f',
	'https://api.github.com/repos/rhasspy/espeak-ng/git/commits/8593723f10cfd9befd50de447f14bf0a9d2a14a4',
];

function sourceAnswers(context: BrowserContext, status: () => number = () => 200) {
	return context.route('https://api.github.com/**', (route) =>
		route.fulfill({
			status: status(),
			headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
			body: JSON.stringify({ sha: route.request().url().split('/').at(-1) }),
		}),
	);
}

function watch(page: Page) {
	const outside: { url: string; method: string; body: string | null; cookie: string | undefined }[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.hostname === 'localhost' || url.protocol === 'data:' || url.protocol === 'blob:') return;
		outside.push({
			url: request.url(),
			method: request.method(),
			body: request.postData(),
			cookie: request.headers().cookie,
		});
	});
	return outside;
}

async function hydrated(page: Page) {
	await page.goto(PAGE);
	const open = page.locator('[data-voice-offer-open]');
	await expect(async () => {
		await open.click({ timeout: 2_000 });
		await expect(page.locator('[data-voice-phase]')).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: 60_000 });
}

const voiceCacheExists = (page: Page) => page.evaluate((name) => caches.has(name), VOICE_CACHE);
const status = (page: Page) => page.locator('[data-voice-status]');

test('offers the neural voice on request and sends nothing before the reader agrees', async ({ page }) => {
	const outside = watch(page);
	await hydrated(page);
	await expect(page.locator('.offer')).toContainText('IP address');
	await expect(page.locator('.offer')).toContainText('CC0 1.0');
	await expect(page.locator('.offer')).toContainText('api.github.com');
	await expect(page.locator('[data-voice-runtime-source] a')).toHaveCount(4);
	await expect(page.locator('[data-voice-runtime-source] a').first()).toHaveAttribute(
		'href',
		'https://github.com/wide-video/piper-phonemize/tree/cfff8e52ebaea37c7e953ae2d06b174acb827ac4',
	);
	await expect(page.locator('[data-voice-download]')).toBeEnabled();
	expect(outside).toEqual([]);
	expect(await voiceCacheExists(page)).toBe(false);

	await page.locator('[data-voice-decline]').click();
	await expect(status(page)).toContainText('Nothing was downloaded');
	await expect(page.locator('.mode')).toHaveText(/^Now on this page: Declined/);
	expect(outside).toEqual([]);
	expect(await voiceCacheExists(page)).toBe(false);
});

test('checks the runtime source, fetches directly from the source, refuses a model that is not the pinned one, and keeps nothing', async ({
	page,
	context,
}) => {
	const outside = watch(page);
	await sourceAnswers(context);
	await page.route('https://huggingface.co/**', (route) =>
		route.fulfill({
			status: 200,
			headers: { 'access-control-allow-origin': '*' },
			body: route.request().url().endsWith('.json') ? CONFIG : Buffer.alloc(2048, 7),
		}),
	);
	await hydrated(page);
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'integrity');
	expect(outside.map(({ url }) => url)).toEqual([...SOURCE_CHECKS, `${MODEL_URL}.json`, MODEL_URL]);
	for (const request of outside) {
		expect(request.method).toBe('GET');
		expect(request.body).toBeNull();
		expect(request.cookie).toBeUndefined();
	}
	expect(await voiceCacheExists(page)).toBe(false);
	await expect(page.locator('.mode')).toHaveText(/^Now on this page: Unavailable or error/);
});

test('names an unavailable or rate-limited source and a refused configuration', async ({ page, context }) => {
	await sourceAnswers(context);
	let answer = 429;
	await page.route('https://huggingface.co/**', (route) =>
		route.fulfill({ status: answer, headers: { 'access-control-allow-origin': '*' }, body: CONFIG }),
	);
	await hydrated(page);
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'rate-limited');
	answer = 503;
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'unavailable');
	expect(await voiceCacheExists(page)).toBe(false);
});

test('cancels a running download and keeps nothing', async ({ page, context }) => {
	await sourceAnswers(context);
	let release: () => void = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route('https://huggingface.co/**', async (route) => {
		if (route.request().url().endsWith('.json')) {
			return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: CONFIG });
		}
		await held;
		await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: 'late' }).catch(() => {});
	});
	await hydrated(page);
	await page.locator('[data-voice-download]').click();
	await page.locator('[data-voice-cancel]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'cancelled');
	release();
	expect(await voiceCacheExists(page)).toBe(false);
});

test('stops before any download when the runtime source is removed, and tells a blocked check apart', async ({
	page,
	context,
}) => {
	const outside = watch(page);
	let answer = 404;
	await sourceAnswers(context, () => answer);
	await hydrated(page);
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'source-removed');
	await expect(status(page)).toContainText('no longer published');
	expect(outside.map(({ url }) => url)).toEqual([SOURCE_CHECKS[0]]);

	answer = 403;
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'source-blocked');
	await expect(status(page)).toContainText('not a removal');
	answer = 429;
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'source-blocked');
	expect(outside.every(({ url }) => url.startsWith('https://api.github.com/'))).toBe(true);
	expect(await voiceCacheExists(page)).toBe(false);
	await expect(page.locator('.mode')).toHaveText(/^Now on this page: Unavailable or error/);
	await expect(page.locator('#native-voice')).toBeVisible();
	await expect(page.locator('[data-voice-download]')).toBeEnabled();
});

test('stops before any download when this site no longer serves a runtime file, and tells a blocked one apart', async ({
	page,
	context,
}) => {
	const outside = watch(page);
	await sourceAnswers(context);
	let answer = 404;
	await context.route(/ort-wasm-simd-threaded[^/]*\.wasm$/, (route) => route.fulfill({ status: answer, body: '' }));
	await hydrated(page);
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'runtime-removed');
	answer = 403;
	await page.locator('[data-voice-download]').click();
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'runtime-blocked');
	expect(outside.some(({ url }) => url.startsWith('https://huggingface.co/'))).toBe(false);
	expect(await voiceCacheExists(page)).toBe(false);
});

test('finds a kept voice that no longer matches its pin and deletes it, without any request', async ({ page }) => {
	const outside = watch(page);
	await page.goto(PAGE);
	await page.evaluate(
		async ({ name, model, config }) => {
			const cache = await caches.open(name);
			const headers = { 'x-v10r-sha256': '3fb6d89734bba7b995e398955722a1aae8ccd237bf64ed67f5256f79300fb62f' };
			await cache.put(model, new Response(new Uint8Array(64), { headers }));
			await cache.put(`${model}.json`, new Response(config, { headers: { 'x-v10r-sha256': '0'.repeat(64) } }));
		},
		{ name: VOICE_CACHE, model: MODEL_URL, config: CONFIG },
	);
	await hydrated(page);
	await expect(status(page)).toHaveAttribute('data-voice-failure', 'corrupted');
	expect(await voiceCacheExists(page)).toBe(false);
	expect(outside).toEqual([]);
});

test('draws the data flow of the chosen case and marks the case the page is in', async ({ page }) => {
	await page.goto(PAGE);
	await expect(page.locator('.mode')).toHaveText(/^Now on this page: Device voice/);
	await expect(page.locator('[data-flow-edge][data-active="true"]')).toHaveCount(3);
	await expect(page.locator('[data-flow-edge="request"]')).toHaveAttribute('data-active', 'false');

	await expect(async () => {
		await page.getByRole('radio', { name: 'First download' }).click({ timeout: 2_000 });
		await expect(page.locator('.mode')).toHaveText(/^Explanation only: First download/, { timeout: 2_000 });
	}).toPass({ timeout: 60_000 });
	await expect(page.locator('[data-flow-step]')).toHaveCount(10);
	await expect(page.locator('[data-flow-edge="request"]')).toHaveAttribute('data-active', 'true');
	await expect(page.locator('[data-flow-step]').nth(1)).toContainText(
		'until then nothing goes to GitHub or Hugging Face',
	);
	await expect(page.locator('[data-flow-step]').nth(2)).toContainText('exact runtime source is still published');
	await expect(page.locator('.never')).toContainText('No text or audio upload');
});

test('keeps the engine in this browser: a second start transfers none of it', async ({ page }) => {
	await page.goto(PAGE);
	const engine: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (!url.search && /\.(wasm|data)$/.test(url.pathname)) engine.push(request.url());
	});
	const start = () =>
		page.evaluate(async () => {
			const worker = new Worker('/src/lib/showcases/read-aloud/synthesis.worker.ts', { type: 'module' });
			const answer = await new Promise<{ kind: string; stage?: string }>((resolve) => {
				worker.onmessage = (event) => resolve(event.data);
				worker.postMessage({
					kind: 'prepare',
					languageData: { url: '/@espeak-ng-data/de.data', bytes: 32_000_000 },
					voiceUrls: [],
				});
			});
			worker.terminate();
			return answer;
		});

	expect(await start()).toEqual(expect.objectContaining({ kind: 'prepared' }));
	expect(engine).toHaveLength(3);
	const kept = () => page.evaluate(async (name) => (await (await caches.open(name)).keys()).length, VOICE_CACHE);
	expect(await kept()).toBe(3);

	await page.reload();
	engine.length = 0;
	expect(await start()).toEqual(expect.objectContaining({ kind: 'prepared' }));
	expect(engine).toEqual([]);
	expect(await kept()).toBe(3);
});
