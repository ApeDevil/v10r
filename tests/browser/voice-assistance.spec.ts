import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { ON_DEVICE, recordOf, speech } from './speech-recorder.ts';

const DOC = '/docs/foundation/cost-efficient-design';
const TUTORIAL = '/de/workflows/ai-project-folder';
const VOICE_CACHE = 'v10r-provisioned-voice-v1';
const CONFIG = JSON.stringify({
	audio: { sample_rate: 22050 },
	espeak: { voice: 'de' },
	inference: { noise_scale: 0.667, length_scale: 1, noise_w: 0.8 },
	phoneme_type: 'espeak',
	phoneme_id_map: { _: [0], '^': [1], $: [2], a: [3] },
	num_symbols: 256,
	num_speakers: 1,
});

const section = (page: Page) => page.locator('.markdown-prose .read-aloud-head [data-read-aloud]').first();
const player = (page: Page) => page.locator('.read-aloud-player').first();
const assistance = (page: Page) => page.locator('dialog[data-voice-assistance]');

function watch(page: Page) {
	const outside: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.hostname !== 'localhost' && url.protocol !== 'data:' && url.protocol !== 'blob:')
			outside.push(request.url());
	});
	return outside;
}

async function readSection(page: Page, path: string) {
	await page.goto(path);
	await expect(section(page)).toBeVisible({ timeout: 60_000 });
	await expect(async () => {
		await section(page).click({ timeout: 2_000 });
		await expect(section(page)).toHaveAttribute('data-read-aloud-state', /reading|unavailable/, { timeout: 2_000 });
	}).toPass({ timeout: 60_000 });
}

async function openVoices(page: Page) {
	await readSection(page, DOC);
	await player(page).locator('[data-read-aloud-settings]').click();
	await expect(assistance(page)).toBeVisible();
	await expect(assistance(page).locator('[data-voice-view="voices"]')).toHaveAttribute('open', '');
}

test.describe('Voice Assistance from a reading', () => {
	test('Change voice plays and stops the same sample per voice, keeps a choice, and the reading uses it', async ({
		page,
	}) => {
		await speech(page, {
			voices: [...ON_DEVICE, { name: 'Second English', lang: 'en-GB', localService: true }],
			hold: true,
		});
		await openVoices(page);
		const english = assistance(page).locator('.voice-group').first();
		await expect(english.locator('h3')).toHaveText('English');
		await english.getByRole('button', { name: 'Play sample: Second English · en-GB' }).click();
		await english.getByRole('button', { name: 'Play sample: Device English · en-US' }).click();
		const { spoken } = await recordOf(page);
		expect(spoken.slice(-2).map((utterance) => [utterance.text, utterance.voice])).toEqual([
			['This is how this voice reads aloud.', 'Second English'],
			['This is how this voice reads aloud.', 'Device English'],
		]);
		const cancels = (await recordOf(page)).cancels;
		await english.getByRole('button', { name: 'Stop sample' }).click();
		expect((await recordOf(page)).cancels).toBeGreaterThan(cancels);
		await english.getByRole('button', { name: 'Second English · en-GB', exact: true }).click();
		await expect(english.getByRole('button', { name: 'Second English · en-GB', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await page.keyboard.press('Escape');
		await expect(assistance(page)).toBeHidden();
		await player(page).locator('[data-read-aloud-pause]').click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Second English');
	});

	test('I hear nothing opens the checks even while the browser reports speech, with a test sample', async ({
		page,
	}) => {
		const outside = watch(page);
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openVoices(page);
		await assistance(page).locator('[data-voice-view="trouble"] summary').click();
		await expect(assistance(page).locator('[data-voice-view="trouble"]')).toHaveAttribute('open', '');
		await expect(assistance(page)).toContainText('neither the system nor this browser tab is muted');
		await assistance(page).getByRole('button', { name: 'Play a test sample' }).click();
		expect((await recordOf(page)).spoken.at(-1)?.text).toBe('This is how this voice reads aloud.');
		await page.keyboard.press('Escape');
		await expect(player(page).locator('[data-read-aloud-pause] .words').nth(1)).toBeVisible();
		expect(outside).toEqual([]);
	});
});

test.describe('The optional downloaded voice', () => {
	async function germanWithoutVoice(page: Page) {
		await speech(page, { voices: ON_DEVICE.filter((voice) => !voice.lang.startsWith('de')) });
		await page
			.context()
			.addCookies([{ name: 'v10r_voice_tester', value: 'spec', url: test.info().project.use.baseURL as string }]);
		await readSection(page, TUTORIAL);
		await expect(assistance(page)).toBeVisible();
		await assistance(page).locator('[data-voice-view="voices"] summary').click();
	}

	test('a missing German voice offers setup and the download, declining sends nothing and keeps nothing', async ({
		page,
	}) => {
		const outside = watch(page);
		await germanWithoutVoice(page);
		const part = assistance(page).locator('[data-voice-provisioned]').first();
		await expect(part).toHaveAttribute('data-voice-provisioned', 'absent');
		await expect(assistance(page)).toContainText('Auf diesem Gerät installiert');
		await part.locator('[data-voice-offer="offer"]').click();
		await expect(part).toHaveAttribute('data-voice-provisioned', 'offer');
		await expect(part).toContainText('IP-Adresse');
		await expect(part.locator('[data-voice-offer="download"]')).toBeVisible();
		await part.locator('[data-voice-offer="decline"]').click();
		await expect(part.locator('[data-voice-provisioned-status]')).not.toBeEmpty();
		expect(outside).toEqual([]);
		expect(await page.evaluate((name) => caches.has(name), VOICE_CACHE)).toBe(false);
	});

	test('the download goes only to the pinned sources after agreement and refuses a model that is not the pinned one', async ({
		page,
		context,
	}) => {
		const outside = watch(page);
		await answerSources(context);
		await page.route('https://huggingface.co/**', (route) =>
			route.fulfill({
				status: 200,
				headers: { 'access-control-allow-origin': '*' },
				body: route.request().url().endsWith('.json') ? CONFIG : Buffer.alloc(2048, 7),
			}),
		);
		await germanWithoutVoice(page);
		const part = assistance(page).locator('[data-voice-provisioned]').first();
		await part.locator('[data-voice-offer="offer"]').click();
		expect(outside).toEqual([]);
		await part.locator('[data-voice-offer="download"]').click();
		await expect(part.locator('[data-voice-provisioned-status]')).toContainText('SHA-256');
		expect(outside.every((url) => /^https:\/\/(api\.github\.com|huggingface\.co)\//.test(url))).toBe(true);
		expect(outside.length).toBeGreaterThan(0);
		expect(await page.evaluate((name) => caches.has(name), VOICE_CACHE)).toBe(false);
	});
});

function answerSources(context: BrowserContext) {
	return context.route('https://api.github.com/**', (route) =>
		route.fulfill({
			status: 200,
			headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
			body: JSON.stringify({ sha: route.request().url().split('/').at(-1) }),
		}),
	);
}
