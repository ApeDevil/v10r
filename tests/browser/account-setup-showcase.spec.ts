import { expect, type Page, test } from '@playwright/test';

/** The account setup on a pretend account. No passkey, message or provider is involved. */

test.use({ serviceWorkers: 'block' });

async function open(page: Page, locale = '') {
	await page.context().addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await page.goto(`${locale}/showcases/account-setup`, { waitUntil: 'load' });
}

const step = (page: Page, id: string) => page.locator(`[data-step="${id}"]`);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function addPasskey(page: Page) {
	await expect(async () => {
		await page.getByRole('button', { name: 'Add passkey' }).click({ timeout: 1_000 });
		await expect(step(page, 'passkey')).toHaveAttribute('data-state', 'done', { timeout: 1_000 });
	}).toPass();
}

test('a signed-out visitor finishes all three steps, and nothing is sent', async ({ page }) => {
	await open(page);
	await addPasskey(page);
	const written: string[] = [];
	page.on('request', (request) => {
		if (request.method() !== 'GET') written.push(request.url());
	});
	await press(page, 'Create codes');
	await expect(page.getByText('MAKE-BELIEVE-0001')).toBeVisible();
	await expect(page.getByText('2 of 3 steps done')).toBeVisible();

	await press(page, 'Prepare Telegram link');
	await press(page, 'I pressed Start');
	await expect(page.getByText('Nothing has arrived from Telegram yet.')).toBeVisible();
	await press(page, 'Open Telegram');
	await press(page, 'I pressed Start');
	await expect(page.getByText('3 of 3 steps done')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Raptor badge earned' })).toBeVisible();
	await expect(page.locator('[data-arrived="telegram"]')).toContainText(
		'we never send a link and never ask for a code',
	);
	expect(written).toEqual([]);
});

test('a blocked bot and a lost passkey open their steps again', async ({ page }) => {
	await open(page);
	await addPasskey(page);
	await step(page, 'channel').locator('summary').click();
	await press(page, 'Prepare Telegram link');
	await press(page, 'Open Telegram');
	await press(page, 'I pressed Start');
	await expect(step(page, 'channel')).toHaveAttribute('data-state', 'done');

	await press(page, 'Block the Telegram bot');
	await expect(step(page, 'channel')).toContainText('Message did not arrive');
	await expect(step(page, 'channel')).toContainText('You have probably blocked the bot');
	await press(page, 'Unblock the Telegram bot');
	await press(page, 'Send test message again');
	await expect(step(page, 'channel')).toHaveAttribute('data-state', 'done');

	await press(page, 'Remove the passkey');
	await expect(step(page, 'passkey')).toHaveAttribute('data-state', 'open');
	await expect(page.getByText('1 of 3 steps done')).toBeVisible();
});

test('Discord refuses until the visitor joined the server', async ({ page }) => {
	await open(page);
	await addPasskey(page);
	await step(page, 'channel').locator('summary').click();
	await press(page, '2. Link Discord');
	await expect(step(page, 'channel')).toContainText('Discord did not accept our message');
	await press(page, '1. Join our server');
	await press(page, 'Send test message again');
	await expect(step(page, 'channel')).toHaveAttribute('data-state', 'done');
});

test('hides on request, comes back on request and keeps what was done', async ({ page }) => {
	await open(page);
	await addPasskey(page);
	await press(page, 'Hide this');
	await expect(page.locator('[data-account-setup]')).toHaveCount(0);
	await press(page, 'Show account setup');
	await expect(page.getByText('1 of 3 steps done')).toBeVisible();
});

test('opens a step by keyboard and moves nothing when less motion is asked for', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await open(page);
	await addPasskey(page);
	const summary = step(page, 'channel').locator('summary');
	await summary.focus();
	await page.keyboard.press('Enter');
	await expect(step(page, 'channel').locator('details')).toHaveAttribute('open', '');
	const moving = await page.locator('[data-account-setup] header svg').evaluate((svg) =>
		[svg, ...svg.querySelectorAll('*')].some((part) => {
			const { transitionDuration, animationName } = getComputedStyle(part);
			return (
				animationName !== 'none' ||
				transitionDuration.split(', ').some((duration) => Number.parseFloat(duration) > 0.001)
			);
		}),
	);
	expect(moving).toBe(false);
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 360, height: 780 } });
	for (const locale of ['', '/de', '/ru']) {
		test(`fits the width in ${locale || 'English'}`, async ({ page }) => {
			await open(page, locale);
			await step(page, 'channel').locator('summary').click();
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
			expect(overflow).toBeLessThanOrEqual(0);
		});
	}
});
