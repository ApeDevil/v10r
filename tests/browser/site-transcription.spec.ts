import { expect, type Page, type Route, test } from '@playwright/test';

/**
 * Voice input through this site, on a production build: `docs/blueprint/testing/strategy.md`.
 * Recording, decoding and resampling are Chromium's own, fed by its built-in test tone. The account
 * and the answer of `/api/transcription` are MOCKED, so nothing here shows what Cloudflare hears.
 */

test.use({
	serviceWorkers: 'block',
	launchOptions: {
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
		args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
	},
});

const SAMPLES_PER_SECOND = 16_000;

async function openChat(page: Page, { offered = true } = {}) {
	await page.addInitScript(() => {
		for (const name of ['SpeechRecognition', 'webkitSpeechRecognition'])
			Object.defineProperty(window, name, { value: undefined, configurable: true });
		localStorage.setItem('v10r:signed-in-until', String(Date.now() + 100_000));
	});
	await page.route('**/api/ai/**', (route) => route.fulfill({ json: { data: { items: [] } } }));
	await page.route('**/api/account/shell**', (route) =>
		route.fulfill({
			json: {
				data: {
					session: {
						user: { id: 'reader-1', name: 'Ada', email: 'ada@example.test' },
						expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
						transcriptionOffered: offered,
					},
					isAdmin: false,
					announcements: [],
				},
			},
		}),
	);
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto('/impressum', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: /Velo/ }).first().click();
	const chat = page.getByRole('complementary', { name: 'Velo assistant' });
	await expect(chat).toBeVisible();
	return chat;
}

async function answerRecordings(page: Page, answer: (route: Route) => Promise<void>) {
	const recordings: Array<{ language: string | null; samples: Int16Array }> = [];
	await page.route('**/api/transcription**', async (route) => {
		const request = route.request();
		const body = request.postDataBuffer() ?? Buffer.alloc(0);
		recordings.push({
			language: new URL(request.url()).searchParams.get('language'),
			samples: new Int16Array(new Uint8Array(body).buffer),
		});
		await answer(route);
	});
	return recordings;
}

const refusal = (status: number, code: string) => (route: Route) =>
	route.fulfill({ status, json: { error: { code, message: code } } });

test('a browser without recognition records, and the text waits in the composer for the person', async ({ page }) => {
	const recordings = await answerRecordings(page, (route) =>
		route.fulfill({ json: { data: { transcript: 'about caching' } } }),
	);
	const chat = await openChat(page);
	const field = chat.getByRole('textbox');
	await field.fill('Tell me');
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect(chat.getByText('sent through this website to Cloudflare, Inc. (USA)')).toBeVisible();
	expect(recordings).toEqual([]);
	await chat.getByRole('button', { name: 'Agree and record for Cloudflare' }).press('Enter');
	await expect(chat.getByRole('status').filter({ hasText: 'Recording, up to one minute' })).toBeVisible();
	await page.waitForTimeout(2_500);
	expect(recordings).toEqual([]);
	await chat.getByRole('button', { name: 'Stop dictation' }).first().click();
	await expect(field).toHaveValue('Tell me about caching');
	await field.press('End');
	await field.pressSequentially('!');
	await expect(field).toHaveValue('Tell me about caching!');
	expect(recordings).toHaveLength(1);
	expect(recordings[0].language).toBe('en-US');
	expect(recordings[0].samples.length).toBeGreaterThan(SAMPLES_PER_SECOND);
	expect(recordings[0].samples.length).toBeLessThan(5 * SAMPLES_PER_SECOND);
	expect(Math.max(...recordings[0].samples.map(Math.abs))).toBeGreaterThan(1_000);
});

test('nothing names Cloudflare where the site does not offer it', async ({ page }) => {
	const chat = await openChat(page, { offered: false });
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect(chat.getByText("Try the microphone key on your device's keyboard")).toBeVisible();
	await expect(chat.getByText('Cloudflare')).toHaveCount(0);
});

for (const [status, code, words] of [
	[429, 'rate_limited', 'Too many recordings in a short time.'],
	[429, 'person_limit', 'You have used your recordings for today.'],
	[429, 'site_limit', "This website's free recordings are used up for today."],
	[503, 'not_counted', 'The transcription service cannot be used right now.'],
	[503, 'not_configured', 'The transcription service cannot be used right now.'],
	[401, 'unauthorized', 'You are no longer signed in.'],
] as const) {
	test(`${code} is said in plain words and typing goes on`, async ({ page }) => {
		const recordings = await answerRecordings(page, refusal(status, code));
		const chat = await openChat(page);
		const field = chat.getByRole('textbox');
		await field.fill('typed');
		await chat.getByRole('button', { name: 'Dictate a message' }).click();
		await chat.getByRole('button', { name: 'Agree and record for Cloudflare' }).click();
		await expect(chat.getByRole('status').filter({ hasText: 'Recording, up to one minute' })).toBeVisible();
		await page.waitForTimeout(1_500);
		await chat.getByRole('button', { name: 'Stop dictation' }).first().click();
		await expect(chat.getByText(words)).toBeVisible();
		await field.press('End');
		await field.pressSequentially(' on');
		await expect(field).toHaveValue('typed on');
		expect(recordings).toHaveLength(1);
	});
}
