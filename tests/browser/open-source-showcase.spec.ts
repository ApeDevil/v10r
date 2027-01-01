import { expect, type Page, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function open(page: Page, locale = '') {
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(`${locale}/showcases/open-source`, { waitUntil: 'load' });
}

const answer = (page: Page) => page.locator('[data-licence]');

async function pick(page: Page, name: RegExp) {
	const choice = page.getByRole('button', { name });
	await expect(async () => {
		await choice.click();
		await expect(choice).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
	}).toPass();
}

test('shows the licence of the picked part, why, and both sides', async ({ page }) => {
	await open(page);
	await expect(answer(page)).toHaveAttribute('data-licence', 'CERN-OHL-S-2.0');
	await expect(answer(page)).toContainText('Give each buyer the design files');

	await pick(page, /^Firmware/);
	await expect(answer(page)).toHaveAttribute('data-licence', 'GPL-3.0-or-later');
	await expect(answer(page)).toContainText('Put it on their own keyboard');
	await expect(answer(page).getByRole('link')).toHaveAttribute('href', 'https://www.gnu.org/licenses/gpl-3.0.html');

	await pick(page, /^Software/);
	await expect(answer(page)).toContainText('Run it as their own site');
	await expect(answer(page)).toContainText('The AGPL closes that gap.');
	await expect(answer(page).getByRole('listitem')).toHaveCount(6);
});

test('names the four rules, its limits and that nobody has done all of it yet', async ({ page }) => {
	await open(page);
	for (const rule of [
		'The past stays private',
		'Every file has a licence',
		'A person publishes',
		'Public text starts nothing',
	])
		await expect(page.getByRole('heading', { name: rule })).toBeVisible();
	await expect(page.getByText('It is not legal advice')).toBeVisible();
	await expect(page.getByText('No project has gone through all of this yet.')).toBeVisible();
});

test('is operable by keyboard alone and asks no server for the answer', async ({ page }) => {
	await open(page);
	await pick(page, /^Firmware/);
	const requests: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'fetch' && !/version\.json|\/_app\//.test(request.url()))
			requests.push(request.url());
	});
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: /^Software/ })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(answer(page)).toContainText('Run it as their own site');
	expect(requests).toEqual([]);
});

for (const locale of ['', '/de', '/ru']) {
	test(`fits a phone without sideways scrolling${locale && ` in ${locale.slice(1)}`}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await open(page, locale);
		for (const choice of await page.locator('.choices button').all()) {
			await choice.click();
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
			expect((await choice.boundingBox())?.height).toBeGreaterThanOrEqual(44);
		}
	});
}
