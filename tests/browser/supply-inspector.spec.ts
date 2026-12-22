import { expect, type Page, test } from '@playwright/test';

const PAGE = '/showcases/supply/inspector';

async function ready(page: Page) {
	await page.goto(PAGE);
	const inspector = page.locator('[data-supply-step]');
	await expect(async () => {
		await page.getByRole('button', { name: 'Next step' }).click();
		await expect(inspector).toHaveAttribute('data-supply-step', 'F1', { timeout: 500 });
	}).toPass();
	await page.getByRole('button', { name: 'Previous step' }).click();
	await expect(inspector).toHaveAttribute('data-supply-step', 'F0');
	return inspector;
}

test('steps every frame by keyboard alone, announcing once per step', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const inspector = await ready(page);
	const status = page.getByRole('status');

	await page.getByRole('button', { name: 'Next step' }).focus();
	const seen = [await status.textContent()];
	for (let step = 1; step < 10; step++) {
		await page.keyboard.press('ArrowRight');
		await expect(inspector).toHaveAttribute('data-supply-step', `F${step}`);
		seen.push(await status.textContent());
	}
	expect(new Set(seen).size).toBe(10);
	await expect(page.getByRole('toolbar', { name: 'Step' })).toContainText('Step 10 of 10');
	await page.keyboard.press('Home');
	await expect(inspector).toHaveAttribute('data-supply-step', 'F0');
	await page.keyboard.press('End');
	await expect(inspector).toHaveAttribute('data-supply-step', 'F9');
	await expect(page.getByRole('button', { name: 'Next step' })).toBeFocused();

	await page.keyboard.press('Tab');
	await expect(page.locator(':focus')).toBeVisible();
	const card = page.locator('[data-supply-card]').first();
	await card.focus();
	await expect(card).toHaveAttribute('aria-label', /observed|inferred|unknown|simulated/);
	expect(errors).toEqual([]);
});

test('shows a reused copy without an arrow and keeps the step across variants', async ({ page }) => {
	const inspector = await ready(page);
	for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next step' }).click();
	await expect(inspector).toHaveAttribute('data-supply-step', 'F3');

	const shared = page.locator('[data-place="network"] [data-supply-card*="code:shared"]');
	await expect(shared).toHaveAttribute('data-state', 'reuse');
	await expect(shared.locator('.arrow')).toHaveCount(0);
	await expect(page.locator('[data-place="network"] [data-state="transfer"] .arrow')).toHaveCount(1);
	await expect(page.getByRole('status')).toContainText('1 file transferred, 21.3 KB');

	await page.getByRole('radio', { name: 'Eager' }).click();
	await expect(inspector).toHaveAttribute('data-supply-variant', 'eager');
	await expect(inspector).toHaveAttribute('data-supply-step', 'F3');
	await expect(page.getByRole('status')).toContainText('Nothing transferred');
});

test('turns code retained on close and lists the blind spots of a reload', async ({ page }) => {
	const inspector = await ready(page);
	for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Next step' }).click();
	await expect(inspector).toHaveAttribute('data-supply-step', 'F5');
	const runtime = page.locator('[data-place="runtime"]');
	await expect(runtime.locator('[data-supply-card="runtime:code:sheet"]')).toHaveAttribute('data-state', 'retained');
	await expect(runtime.locator('[data-kind="unit"]')).toHaveCount(0);

	for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next step' }).click();
	await expect(inspector).toHaveAttribute('data-supply-step', 'F7');
	await expect(page.locator('[data-supply-blind-spots]')).not.toHaveAttribute('data-supply-blind-spots', '0');
	await expect(page.locator('[data-place="network"] [data-evidence="unknown"]').first()).toBeVisible();
});

test('reduced motion stops the animation and keeps every word', async ({ browser }) => {
	const read = async (reducedMotion: 'reduce' | 'no-preference') => {
		const context = await browser.newContext({ reducedMotion });
		const page = await context.newPage();
		await ready(page);
		await page.getByRole('button', { name: 'Next step' }).click();
		await page.getByRole('button', { name: 'Next step' }).click();
		const dot = page.locator('[data-place="runtime"] .dot').first();
		const animation = await dot.evaluate((el) => getComputedStyle(el).animationName);
		const arrow = await page
			.locator('[data-place="network"] .arrow')
			.first()
			.evaluate((el) => getComputedStyle(el).animationName);
		await page.getByRole('radio', { name: 'Text view' }).click();
		await page.getByRole('radio', { name: 'All steps' }).click();
		const text = await page.locator('[data-supply-text-view]').innerText();
		await context.close();
		return { animation, arrow, text };
	};
	const reduced = await read('reduce');
	const moving = await read('no-preference');
	expect(reduced.animation).toBe('none');
	expect(reduced.arrow).toBe('none');
	expect(moving.animation).not.toBe('none');
	expect(reduced.text).toBe(moving.text);
	expect(reduced.text).toContain('reused');
});

test('fits a 360 px phone and reaches every place from the selector', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
	const page = await context.newPage();
	await ready(page);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
	for (const [name, place] of [
		['Desk', 'desk'],
		['Server', 'server'],
		['Network', 'network'],
		['Browser storage', 'storage'],
		['Runtime', 'runtime'],
	]) {
		await page.getByRole('radio', { name }).click();
		await expect(page.locator(`[data-place="${place}"]`)).toBeVisible();
		await expect(page.locator('[data-place]:visible')).toHaveCount(1);
	}
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
	await context.close();
});
