import { expect, type Page, test } from '@playwright/test';
import { listening, type MockedSupport, mockRecognition, recognitions, say } from './mocked-recognition.ts';

/** The Voice Input showcase. Recognition is MOCKED, so nothing here shows what a real browser hears or supports. */

test.use({ serviceWorkers: 'block' });

async function open(page: Page, support: MockedSupport, locale = '') {
	await mockRecognition(page, support);
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(`${locale}/showcases/voice-input`, { waitUntil: 'load' });
}

const path = (page: Page, id: string) => page.locator(`[data-path="${id}"]`);

async function check(page: Page, name = 'Check this browser') {
	await expect(async () => {
		await page.getByRole('button', { name }).click();
		await expect(page.locator('[data-next]')).not.toBeEmpty({ timeout: 2_000 });
	}).toPass();
}

test('says where the voice goes on every path before anything is pressed', async ({ page }) => {
	await open(page, { local: 'available', remote: 'available' });
	await expect(path(page, 'on-device')).toContainText('It stays on this device.');
	await expect(path(page, 'browser-service')).toContainText('To the maker of your browser');
	await expect(path(page, 'site-service')).toContainText('to Cloudflare, Inc. (USA)');
	await expect(page.locator('[data-availability]')).toHaveCount(0);
	expect(await recognitions(page)).toEqual([]);
});

test('shows what the browser supports per language and starts nothing', async ({ page }) => {
	await open(page, { local: 'downloadable', remote: 'available' });
	const foreign: string[] = [];
	page.on('request', (request) => {
		if (new URL(request.url()).origin !== new URL(page.url()).origin) foreign.push(request.url());
	});
	await check(page);
	await expect(path(page, 'on-device').getByText('Language can be downloaded')).toHaveCount(3);
	await expect(path(page, 'browser-service').getByText('Ready')).toHaveCount(3);
	await expect(path(page, 'site-service').getByText('Not available')).toHaveCount(3);
	await expect(page.getByText('you are asked first')).toBeVisible();
	expect(await recognitions(page)).toEqual([]);
	expect(foreign).toEqual([]);
});

test('dictates on the device into the text field, which stays editable', async ({ page }) => {
	await open(page, { local: 'available', remote: 'available' });
	await check(page);
	await expect(page.getByText('listening starts on this device')).toBeVisible();
	const field = page.getByRole('textbox', { name: 'Your text' });
	await field.fill('Buy');
	await page.getByRole('button', { name: 'Dictate', exact: true }).click();
	await listening(page);
	expect((await recognitions(page))[0]).toMatchObject({ processLocally: true, lang: 'en-US' });
	await say(page, 'some milk');
	await expect(field).toHaveValue('Buy some milk');
	await page.getByRole('button', { name: 'Stop', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Dictate', exact: true })).toBeVisible();
	await field.press('End');
	await field.pressSequentially('!');
	await expect(field).toHaveValue('Buy some milk!');
});

test('asks before the online service hears anything', async ({ page }) => {
	await open(page, { local: 'unavailable', remote: 'available' });
	await check(page);
	await page.getByRole('button', { name: 'Dictate', exact: true }).click();
	await expect(page.getByText('your browser sends your voice to its maker')).toBeVisible();
	expect(await recognitions(page)).toEqual([]);
	await page.getByRole('button', { name: 'Agree and dictate online' }).click();
	await listening(page);
	expect((await recognitions(page))[0].processLocally).toBe(false);
});

test('points to the keyboard where the browser offers nothing', async ({ page }) => {
	await open(page, { local: 'unavailable', remote: 'unavailable' });
	await check(page);
	await expect(page.getByText('This browser offers no way here.')).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Your text' })).toBeEnabled();
});

for (const [locale, button, field] of [
	['/de', 'Diesen Browser prüfen', 'Ihr Text'],
	['/ru', 'Проверить этот браузер', 'Ваш текст'],
] as const) {
	test(`fits a phone in ${locale}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await open(page, { local: 'downloadable', remote: 'available' }, locale);
		await check(page, button);
		await expect(page.getByRole('textbox', { name: field })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	});
}
