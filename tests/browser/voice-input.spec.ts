import { expect, type Page, test } from '@playwright/test';

/**
 * The microphone of the chat composer, on a production build: `docs/blueprint/testing/strategy.md`.
 * Recognition is MOCKED: an init script replaces `SpeechRecognition`, so nothing here shows what a
 * real browser hears.
 */

test.use({ serviceWorkers: 'block' });

interface MockOptions {
	local: 'available' | 'downloadable' | 'unavailable';
	remote: 'available' | 'unavailable';
}

interface MockedWindow {
	recognitions: Array<{ processLocally: boolean; lang: string; stopped: boolean; aborted: boolean }>;
	say: (...results: string[]) => void;
	refuse: (error: string) => void;
}

async function openChat(page: Page, options: MockOptions, { signedIn = true, locale = '' } = {}) {
	await page.addInitScript((given) => {
		const mocked = window as unknown as Record<string, unknown>;
		const recognitions: Array<Record<string, unknown>> = [];
		const status = { ...given };
		class Recognition {
			lang = '';
			stopped = false;
			aborted = false;
			onresult?: (event: unknown) => void;
			onerror?: (event: unknown) => void;
			onend?: () => void;
			start() {
				recognitions.push(this as unknown as Record<string, unknown>);
			}
			stop() {
				this.stopped = true;
				setTimeout(() => this.onend?.(), 50);
			}
			abort() {
				this.aborted = true;
			}
			static async available({ processLocally }: { processLocally: boolean }) {
				return processLocally ? status.local : status.remote;
			}
			static async install() {
				status.local = 'available';
				return true;
			}
		}
		Object.assign(Recognition.prototype, { processLocally: false });
		const latest = () => recognitions.at(-1) as unknown as Recognition;
		Object.assign(mocked, {
			SpeechRecognition: Recognition,
			recognitions,
			say: (...results: string[]) => latest().onresult?.({ results: results.map((transcript) => [{ transcript }]) }),
			refuse: (error: string) => {
				latest().onerror?.({ error });
				latest().onend?.();
			},
		});
	}, options);
	await page.route('**/api/ai/**', (route) => route.fulfill({ json: { data: { items: [] } } }));
	await page.route('**/api/account/shell**', (route) =>
		route.fulfill({
			json: {
				data: {
					session: signedIn
						? {
								user: { id: 'reader-1', name: 'Ada', email: 'ada@example.test' },
								expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
							}
						: null,
					isAdmin: false,
					announcements: [],
				},
			},
		}),
	);
	if (signedIn)
		await page.addInitScript(() => localStorage.setItem('v10r:signed-in-until', String(Date.now() + 100_000)));
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(`${locale}/impressum`, { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: /Velo/ }).first().click();
	const chat = page.getByRole('complementary', { name: 'Velo assistant' });
	await expect(chat).toBeVisible();
	return chat;
}

const recognitions = (page: Page) =>
	page.evaluate(() =>
		(window as unknown as MockedWindow).recognitions.map(({ processLocally, lang, stopped, aborted }) => ({
			processLocally,
			lang,
			stopped,
			aborted,
		})),
	);
const listening = (page: Page) => expect.poll(async () => (await recognitions(page)).length).toBeGreaterThan(0);
const say = (page: Page, ...results: string[]) =>
	page.evaluate((heard) => (window as unknown as MockedWindow).say(...heard), results);

test('the page lets this site itself ask for the microphone', async ({ page }) => {
	const response = await page.goto('/impressum');
	expect(response?.headers()['permissions-policy']).toContain('microphone=(self)');
});

test('dictated words join the typed ones and wait for the person to send them', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' });
	const field = chat.getByRole('textbox');
	await field.fill('Tell me');
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect(chat.getByRole('status').filter({ hasText: 'Your voice stays on this device' })).toBeVisible();
	expect(await recognitions(page)).toEqual([{ processLocally: true, lang: 'en-US', stopped: false, aborted: false }]);
	await say(page, 'about');
	await expect(field).toHaveValue('Tell me about');
	await say(page, 'about caching');
	await expect(field).toHaveValue('Tell me about caching');
	await chat.getByRole('button', { name: 'Stop dictation' }).first().click();
	await expect(chat.getByRole('button', { name: 'Dictate a message' })).toBeVisible();
	await expect(field).toHaveValue('Tell me about caching');
	await expect(chat.getByRole('button', { name: 'Send message' })).toBeEnabled();
});

test('typing during a dictation keeps the typed text and closes the microphone', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' });
	const field = chat.getByRole('textbox');
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await listening(page);
	await say(page, 'hello');
	await field.press('End');
	await field.pressSequentially('!');
	await expect(field).toHaveValue('hello!');
	await expect.poll(async () => (await recognitions(page))[0].aborted).toBe(true);
	await say(page, 'hello again');
	await expect(field).toHaveValue('hello!');
});

test('minimizing the chat closes the microphone', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' });
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await chat.getByRole('button', { name: 'Minimize' }).click();
	await expect.poll(async () => (await recognitions(page))[0].aborted).toBe(true);
});

test('the language download is offered, and dictation starts only on a further press', async ({ page }) => {
	const chat = await openChat(page, { local: 'downloadable', remote: 'available' });
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await chat.getByRole('button', { name: 'Download language' }).click();
	await expect(chat.getByRole('button', { name: 'Dictate on this device' })).toBeVisible();
	expect(await recognitions(page)).toEqual([]);
	await chat.getByRole('button', { name: 'Dictate on this device' }).press('Enter');
	await expect.poll(async () => (await recognitions(page))[0]?.processLocally).toBe(true);
});

test('the online service waits for an agreement, which is remembered and can be withdrawn', async ({ page }) => {
	const chat = await openChat(page, { local: 'unavailable', remote: 'available' });
	const microphone = chat.getByRole('button', { name: 'Dictate a message' });
	await microphone.click();
	await expect(chat.getByText('your browser sends your voice to its maker')).toBeVisible();
	await chat.getByRole('button', { name: 'Close', exact: true }).last().click();
	expect(await recognitions(page)).toEqual([]);

	await microphone.click();
	await chat.getByRole('button', { name: 'Agree and dictate online' }).click();
	await expect.poll(async () => (await recognitions(page)).length).toBe(1);
	expect((await recognitions(page))[0].processLocally).toBe(false);
	await chat.getByRole('button', { name: 'Stop dictation' }).first().click();
	await expect(microphone).toBeVisible();

	await microphone.click();
	await expect.poll(async () => (await recognitions(page)).length).toBe(2);
	await chat.getByRole('button', { name: 'Voice input settings' }).click();
	await chat.getByRole('button', { name: 'Withdraw agreement' }).click();
	await expect(chat.getByRole('button', { name: 'Agree and dictate online' })).toBeVisible();
	expect(await recognitions(page)).toHaveLength(2);
});

test('a refused microphone is explained and typing goes on', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' });
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await listening(page);
	await page.evaluate(() => (window as unknown as MockedWindow).refuse('not-allowed'));
	await expect(chat.getByText('The browser blocked the microphone.')).toBeVisible();
	await chat.getByRole('textbox').fill('typed');
	await expect(chat.getByRole('textbox')).toHaveValue('typed');
	expect(await recognitions(page)).toHaveLength(1);
});

test('without any recognition the button names the keyboard microphone', async ({ page }) => {
	const chat = await openChat(page, { local: 'unavailable', remote: 'unavailable' });
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect(chat.getByText("Try the microphone key on your device's keyboard")).toBeVisible();
	await expect(chat.getByRole('textbox')).toBeEnabled();
});

test('a German page dictates German', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' }, { locale: '/de' });
	await chat.getByRole('button', { name: 'Nachricht diktieren' }).click();
	await expect.poll(async () => (await recognitions(page))[0]?.lang).toBe('de-DE');
});

test('no voice code loads before the first press', async ({ page }) => {
	const voiceScripts: string[] = [];
	page.on('response', async (response) => {
		if (!response.url().endsWith('.js')) return;
		if ((await response.text().catch(() => '')).includes('v10r:voice-input')) voiceScripts.push(response.url());
	});
	const chat = await openChat(page, { local: 'available', remote: 'available' });
	await page.waitForLoadState('networkidle');
	expect(voiceScripts).toEqual([]);
	await chat.getByRole('button', { name: 'Dictate a message' }).click();
	await expect.poll(() => voiceScripts.length).toBe(1);
});

test('a signed-out visitor meets the same gate as for typing', async ({ page }) => {
	const chat = await openChat(page, { local: 'available', remote: 'available' }, { signedIn: false });
	const microphone = chat.getByRole('button', { name: 'Dictate a message' });
	await expect(microphone).toBeDisabled();
	await expect(microphone).toHaveAttribute('aria-describedby', 'velo-signin-hint');
	expect(await recognitions(page)).toEqual([]);
});
