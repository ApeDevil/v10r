import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { ON_DEVICE, recordOf, speech } from './speech-recorder.ts';

const PLAIN = '/privacy';
const DOC = '/docs/foundation/cost-efficient-design';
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

const bar = (page: Page) => page.locator('[data-page-reading-bar]');
const barButton = (page: Page, name: string) => bar(page).locator(`[data-page-reading="${name}"]`);
const start = (page: Page) => bar(page).locator('[data-read-aloud]');
const assistance = (page: Page) => page.locator('dialog[data-voice-assistance]');
const say = (page: Page, step: 'end' | 'fail') =>
	page.evaluate((step) => (window as never as Record<string, Record<string, () => void>>).__speech[step](), step);

function watch(page: Page) {
	const outside: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.hostname !== 'localhost' && url.protocol !== 'data:' && url.protocol !== 'blob:')
			outside.push(request.url());
	});
	return outside;
}

async function openBar(page: Page, path: string, entryName = 'Read aloud') {
	await page.goto(path);
	await page
		.getByRole('dialog', { name: /Cookie/ })
		.getByRole('button', { name: /^(Reject all|Alle ablehnen)$/ })
		.click({ timeout: 60_000 });
	const entry = page.getByRole('button', { name: entryName, exact: true }).first();
	await expect(async () => {
		await entry.click({ timeout: 2_000 });
		await expect(bar(page)).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: 60_000 });
}

const spokenTexts = async (page: Page) => (await recordOf(page)).spoken.map((utterance) => utterance.text);
const textOf = async (page: Page, selector: string) =>
	`${(await page.locator(selector).first().innerText()).replace(/\s+/g, ' ').trim()}`;

test.describe('Read aloud for any page', () => {
	test('reads a page without controls of its own from the beginning, its main text only, and sends nothing', async ({
		page,
	}) => {
		const outside = watch(page);
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openBar(page, PLAIN);
		await expect(start(page)).toBeFocused();
		await expect(start(page)).toHaveAccessibleName('Read this page aloud from the beginning');
		await start(page).click();
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect.poll(() => spokenTexts(page)).toHaveLength(1);
		expect((await spokenTexts(page))[0]).toBe(`${await textOf(page, '#main-content h1')}.`);
		for (let step = 0; step < 4; step += 1) await say(page, 'end');
		const said = (await spokenTexts(page)).join(' ');
		expect(said).not.toContain('Read this page aloud');
		expect(said).not.toMatch(/Skip to main|Search\.\.\./);
		await expect(bar(page).locator('.read-aloud-player')).toBeVisible();
		await start(page).click();
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'idle');
		await expect(bar(page).locator('.read-aloud-player')).toHaveCount(0);
		expect(outside).toEqual([]);
	});

	test('starts at a chosen section, a picked paragraph or the selected text, and leaves ordinary clicks alone', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openBar(page, DOC);
		await bar(page).locator('.page-reading-sections summary').click();
		const sections = bar(page).locator('[data-page-reading="section"]');
		expect(await sections.count()).toBeGreaterThan(2);
		const third = (await sections.nth(2).innerText()).trim();
		await sections.nth(2).click();
		await expect.poll(async () => (await spokenTexts(page)).at(-1)).toBe(`${third}.`);

		const paragraph = page.locator('#reading-body p').nth(3);
		const before = (await recordOf(page)).spoken.length;
		await paragraph.click();
		expect((await recordOf(page)).spoken.length).toBe(before);

		await barButton(page, 'pick').click();
		await expect(barButton(page, 'pick')).toHaveAttribute('aria-pressed', 'true');
		await expect(bar(page).locator('[data-page-reading-when="picking"]')).toBeVisible();
		await paragraph.click();
		await expect
			.poll(async () => (await spokenTexts(page)).at(-1))
			.toBe(await textOf(page, '#reading-body p >> nth=3'));
		await expect(barButton(page, 'pick')).toHaveAttribute('aria-pressed', 'false');

		await barButton(page, 'pick').click();
		await page.keyboard.press('Escape');
		await expect(barButton(page, 'pick')).toHaveAttribute('aria-pressed', 'false');
		const afterEscape = (await recordOf(page)).spoken.length;
		await page.locator('#reading-body p').nth(5).click();
		expect((await recordOf(page)).spoken.length).toBe(afterEscape);

		await page
			.locator('#reading-body p')
			.nth(6)
			.evaluate((element) => {
				const range = document.createRange();
				range.selectNodeContents(element);
				document.getSelection()?.removeAllRanges();
				document.getSelection()?.addRange(range);
			});
		await expect(barButton(page, 'selection')).toBeVisible();
		await barButton(page, 'selection').click();
		await expect
			.poll(async () => (await spokenTexts(page)).at(-1))
			.toBe(await textOf(page, '#reading-body p >> nth=6'));
	});

	test('one reading at a time with the document’s own controls, and a navigation stops it', async ({ page }) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openBar(page, DOC);
		await start(page).click();
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'reading');
		const section = page.locator('#reading-body [data-read-aloud]').first();
		await section.click();
		await expect(section).toHaveAttribute('data-read-aloud-state', 'reading');
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'idle');
		await start(page).click();
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'reading');
		const cancels = (await recordOf(page)).cancels;
		await page.locator('#main-content a[href$="/docs"]').first().click();
		await expect(page).toHaveURL(/\/docs$/);
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'idle');
		expect((await recordOf(page)).cancels).toBeGreaterThan(cancels);
		await expect(bar(page)).toBeVisible();
		await barButton(page, 'close').click();
		await expect(bar(page)).toBeHidden();
	});

	test('Change voice plays and stops the same sample per voice, keeps a choice, and the reading uses it', async ({
		page,
	}) => {
		await speech(page, {
			voices: [...ON_DEVICE, { name: 'Second English', lang: 'en-GB', localService: true }],
			hold: true,
		});
		await openBar(page, PLAIN);
		await barButton(page, 'voices').click();
		await expect(assistance(page)).toBeVisible();
		await expect(assistance(page).locator('[data-voice-view="voices"]')).toHaveAttribute('open', '');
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
		await start(page).click();
		await expect.poll(async () => (await recordOf(page)).spoken.at(-1)?.voice).toBe('Second English');
	});

	test('I hear nothing opens the checks even while the browser reports speech, with a test sample', async ({
		page,
	}) => {
		await speech(page, { voices: ON_DEVICE, hold: true });
		await openBar(page, PLAIN);
		await start(page).click();
		await expect(start(page)).toHaveAttribute('data-read-aloud-state', 'reading');
		await barButton(page, 'trouble').click();
		await expect(assistance(page).locator('[data-voice-view="trouble"]')).toHaveAttribute('open', '');
		await expect(assistance(page)).toContainText('neither the system nor this browser tab is muted');
		await assistance(page).getByRole('button', { name: 'Play a test sample' }).click();
		expect((await recordOf(page)).spoken.at(-1)?.text).toBe('This is how this voice reads aloud.');
		await page.keyboard.press('Escape');
		await expect(bar(page).locator('[data-read-aloud-pause] .words').nth(1)).toBeVisible();
	});
});

test.describe('The optional downloaded voice from any page', () => {
	async function germanWithoutVoice(page: Page) {
		await speech(page, { voices: ON_DEVICE.filter((voice) => !voice.lang.startsWith('de')) });
		await page
			.context()
			.addCookies([{ name: 'v10r_voice_tester', value: 'spec', url: test.info().project.use.baseURL as string }]);
		await openBar(page, `/de${PLAIN}`, 'Vorlesen');
		await start(page).click();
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
