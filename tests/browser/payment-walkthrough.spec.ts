import { expect, type Page, test } from '@playwright/test';

const PAGE = '/showcases/payment-walkthrough';

async function ready(page: Page, path = PAGE) {
	await page.goto(path);
	const next = page.getByRole('button', { name: 'Next' });
	await expect(next).toBeEnabled();
	await expect(async () => {
		await page.getByRole('radio', { name: 'Decline' }).click();
		await expect(page.locator('.summary')).toContainText('refused', { timeout: 500 });
	}).toPass();
	await page.getByRole('radio', { name: 'Success' }).click();
	return next;
}

async function stepToEnd(page: Page) {
	const next = page.getByRole('button', { name: 'Next' });
	while (await next.isEnabled()) await next.click();
}

const credits = (page: Page) => page.locator('.counts .credits');

test('every scenario steps through in the browser and sends nothing anywhere', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await ready(page);
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
	const storage = await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]);

	await expect(page.locator('.message.current')).toHaveCount(1);
	await expect(page.locator('.panel.step')).toContainText('Visitor → Browser');
	await stepToEnd(page);
	await expect(page.locator('.panel.step')).toContainText('Confirmed');
	await expect(credits(page)).toHaveText('1');

	for (const [scenario, credited, status] of [
		['Decline', '0', 'expired'],
		['Cancel', '0', 'expired'],
		['Retry', '1', 'paid'],
		['Duplicate notification', '1', 'paid'],
	] as const) {
		await page.getByRole('radio', { name: scenario }).click();
		await expect(page.getByText(/^Step 1 of/).first()).toBeVisible();
		await expect(credits(page)).toHaveText('0');
		await stepToEnd(page);
		await expect(credits(page), scenario).toHaveText(credited);
		await expect(page.locator('.attempts .status').first()).toHaveText(
			status === 'paid' && scenario === 'Retry' ? 'expired' : status,
		);
	}

	await page.getByRole('button', { name: 'Previous' }).click();
	await page.getByRole('button', { name: 'Replay' }).click();
	await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
	await page.getByRole('button', { name: 'Pause' }).click();
	await page.getByRole('button', { name: 'Reset' }).click();
	await expect(page.getByRole('radio', { name: 'Success' })).toBeChecked();
	await expect(page.locator('.panel.step')).toContainText('Step 1 of 14');

	expect(requests).toEqual([]);
	expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual(storage);
	expect(errors).toEqual([]);
});

test('a return address credits nothing; only the verified event does, and a repeated event counts once', async ({
	page,
}) => {
	await ready(page);
	await page.getByRole('radio', { name: 'Duplicate notification' }).click();
	const next = page.getByRole('button', { name: 'Next' });
	const step = page.locator('.panel.step');
	while (!(await step.textContent())?.includes('Back to the success address')) await next.click();
	await expect(credits(page)).toHaveText('0');
	await next.click();
	await expect(step).toContainText('Simulated here');
	await expect(step).toContainText('In a real integration');
	while (!(await step.textContent())?.includes('open → paid')) await next.click();
	await expect(credits(page)).toHaveText('1');
	await expect(page.locator('.panel.state')).toContainText('Changed in this step');
	await stepToEnd(page);
	await expect(credits(page)).toHaveText('1');
	await expect(page.locator('.counts dd').first()).toHaveText('2');
	await expect(page.locator('.actor[data-actor="database"] li.latest')).toContainText('still one credit');
});

test('keyboard alone picks a scenario and steps', async ({ page }) => {
	await ready(page);
	await page.getByRole('radio', { name: 'Success' }).focus();
	await page.keyboard.press('ArrowRight');
	await expect(page.getByRole('radio', { name: 'Decline' })).toBeChecked();
	await page.getByRole('button', { name: 'Next' }).focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await expect(page.locator('.panel.step')).toContainText('Step 3 of 13');
	await expect(page.locator('.message[aria-current="step"]')).toContainText('Create attempt A');
});

test('reads without script: the banner and the success messages are in the document', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(`/de${PAGE}`);
	await expect(page.getByText('Simulation: Es fließt kein Geld')).toBeVisible();
	await expect(page.locator('.message')).toHaveCount(14);
	await expect(page.locator('.limits li')).toHaveCount(4);
	await context.close();
});

test('reduced motion: playing advances without smooth scrolling or transitions', async ({ browser }) => {
	const context = await browser.newContext({ reducedMotion: 'reduce' });
	const page = await context.newPage();
	await ready(page);
	const transition = await page
		.locator('.message')
		.first()
		.evaluate((node) => getComputedStyle(node).transitionDuration);
	expect(Number.parseFloat(transition)).toBeLessThan(0.001);
	await page.getByRole('button', { name: 'Play', exact: true }).click();
	await expect(page.locator('.panel.step')).toContainText('Step 2 of 14', { timeout: 5000 });
	await page.getByRole('button', { name: 'Pause' }).click();
	await context.close();
});

for (const [name, viewport] of [
	['phone', { width: 360, height: 780 }],
	['desktop', { width: 1280, height: 900 }],
] as const)
	test(`fits on a ${name}: no sideways scroll`, async ({ browser }) => {
		const context = await browser.newContext({ viewport, isMobile: name === 'phone', hasTouch: name === 'phone' });
		const page = await context.newPage();
		await ready(page);
		await page.getByRole('radio', { name: 'Retry' }).click();
		await stepToEnd(page);
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(overflow).toBeLessThanOrEqual(1);
		await context.close();
	});
