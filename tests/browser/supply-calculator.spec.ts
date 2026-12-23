import { expect, type Page, test } from '@playwright/test';

const PAGE = '/showcases/supply';

async function openCalculator(page: Page) {
	await page.goto(PAGE);
	const calculator = page.locator('[data-loading-strategy-calculator]');
	await expect(async () => {
		await page.getByRole('button', { name: 'Open the calculator' }).click({ timeout: 1000 });
		await expect(calculator).toBeVisible({ timeout: 2000 });
	}).toPass();
	return calculator;
}

async function choosePreset(page: Page, name: string) {
	await page.getByRole('radio', { name, exact: true }).click();
}

const isCalculator = (script: string) => script.includes('data-loading-strategy-calculator');

function recordScripts(page: Page): string[] {
	const scripts: string[] = [];
	page.on('response', async (response) => {
		if (response.url().endsWith('.js')) scripts.push(await response.text().catch(() => ''));
	});
	return scripts;
}

const decision = (page: Page, name: string) => page.locator(`[data-decision="${name}"]`);

test('fetches the calculator on request, answers in the browser and asks no server', async ({ page }) => {
	const errors: string[] = [];
	const requested: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const scripts = recordScripts(page);
	await page.goto(PAGE);
	await page.waitForLoadState('networkidle');
	expect(scripts.length).toBeGreaterThan(10);
	expect(scripts.filter(isCalculator)).toEqual([]);
	await page.getByRole('button', { name: 'Open the calculator' }).click();
	const calculator = page.locator('[data-loading-strategy-calculator]');
	await expect(calculator).toBeVisible();
	await expect.poll(() => scripts.filter(isCalculator).length).toBe(1);
	await expect(page.getByRole('heading', { name: 'Which way fits your tools?' })).toBeFocused();

	await expect(decision(page, 'suspension')).toHaveAttribute('data-outcome', 'adopt');
	await expect(decision(page, 'memory')).toHaveAttribute('data-outcome', 'leave-unchanged');
	await expect(decision(page, 'memory')).toContainText('kept');
	await expect(decision(page, 'code')).toHaveAttribute('data-outcome', 'leave-unchanged');
	await expect(calculator.locator('[data-layer]')).toHaveCount(5);
	await expect(calculator.locator('[data-strategy]')).toHaveCount(4);

	page.on('request', (request) => requested.push(request.url()));
	await page.getByLabel('Work while hidden').fill('0');
	await expect(decision(page, 'suspension')).toHaveAttribute('data-rule', 'suspension-nothing-to-stop');
	await choosePreset(page, 'Two heavy tools that one session in twenty uses');
	await expect(decision(page, 'code')).toHaveAttribute('data-rule', 'code-on-demand-cheaper');
	expect(requested.filter((url) => !url.includes('/api/analytics'))).toEqual([]);
	expect(errors).toEqual([]);
});

test('marks a wrong input, takes an empty one as unknown, and resets', async ({ page }) => {
	const calculator = await openCalculator(page);
	await choosePreset(page, 'Two heavy tools that one session in twenty uses');
	const usage = page.getByLabel('Visits that use a given tool (%)');
	await usage.fill('120');
	await expect(usage).toHaveAttribute('aria-invalid', 'true');
	await expect(usage).toHaveAccessibleDescription('This cannot be more than 100 %.');
	await expect(calculator.getByRole('status')).toContainText('No answer');
	await expect(calculator.locator('[data-decision]')).toHaveCount(0);

	await usage.fill('');
	await expect(decision(page, 'code')).toHaveAttribute('data-outcome', 'measure-first');
	await expect(decision(page, 'code')).toContainText('Measure next: Visits that use a given tool (%)');
	await expect(page.locator('[data-missing]')).toContainText('Visits that use a given tool (%)');

	await page.getByRole('button', { name: 'Reset the inputs' }).click();
	await expect(usage).toHaveValue('5');
	await expect(decision(page, 'code')).toHaveAttribute('data-outcome', 'adopt');

	await page.getByLabel('Round trip (ms)').fill('200');
	await expect(page.locator('[data-outside-evidence]')).toContainText('Round trip (ms)');
	await expect(decision(page, 'code')).toHaveAttribute('data-rule', 'code-outside-evidence');
});

test('works by keyboard alone', async ({ page }) => {
	const calculator = await openCalculator(page);
	await page.keyboard.press('Tab');
	const chosen = page.getByRole('radio', { name: /reopened all the time/ });
	await expect(chosen).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(
		page.getByRole('radio', { name: 'Heavy rare tools that keep edits only in the open instance' }),
	).toBeChecked();
	await expect(calculator.getByRole('status')).toContainText('Change: stored copies.');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Reset the inputs' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByLabel('Number of similar tools')).toBeFocused();

	const hidden = page.getByRole('group', { name: 'Hidden tool', exact: true });
	await page.getByLabel('Work while hidden').fill('200');
	await hidden.getByRole('radio', { name: 'stops when hidden' }).focus();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Space');
	await expect(hidden.getByRole('radio', { name: 'keeps working' })).toBeChecked();
	await expect(calculator.getByRole('status')).toContainText('Change: suspension, stored copies.');
});

test('shows each group of a mixed set, and fits a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const calculator = await openCalculator(page);
	await choosePreset(page, 'Small frequent tools beside heavy rare ones');
	await expect(calculator.getByRole('status')).toContainText('Change for some tools: code supply.');
	await expect(decision(page, 'code')).toHaveAttribute('data-outcome', 'leave-unchanged');
	await page.getByRole('radio', { name: 'heavy rare tools', exact: true }).click();
	await expect(decision(page, 'code')).toHaveAttribute('data-outcome', 'adopt');
	await page.getByText('More inputs').first().click();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('a failed load leaves the page and offers another try', async ({ page }) => {
	await page.goto(PAGE, { waitUntil: 'load' });
	const open = page.getByRole('button', { name: 'Open the calculator' });
	await page.waitForTimeout(1500);
	await page.route('**/_app/immutable/**', (route) => route.abort());
	await open.click();
	await expect(page.getByRole('alert')).toContainText('did not load');
	await page.unroute('**/_app/immutable/**');
	await open.click();
	await expect(page.locator('[data-loading-strategy-calculator]')).toBeVisible();
});

test('the measured Desk pages never ask for the calculator', async ({ page }) => {
	const scripts = recordScripts(page);
	for (const variant of ['eager', 'adaptive']) {
		await page.goto(`/showcases/supply/desk/${variant}`);
		await page.waitForLoadState('networkidle');
	}
	expect(scripts.length).toBeGreaterThan(50);
	expect(scripts.filter(isCalculator)).toEqual([]);
});
