import { expect, test } from '@playwright/test';

const PHONE = { width: 375, height: 812 };

test('the tour shows the problem, then the same form with the pattern', async ({ page }) => {
	await page.goto('/tour');
	const forms = page.locator('ol.steps form');
	const message = page.getByText('Saved', { exact: true });
	await forms.nth(0).getByRole('button', { name: 'Save' }).click();
	await expect(message).toHaveCount(0);
	await expect(async () => {
		await forms.nth(1).getByRole('button', { name: 'Save' }).click();
		await expect(message.first()).toBeVisible({ timeout: 1000 });
	}).toPass();
	await expect(page.locator('ol.steps > li')).toHaveCount(5);
	await page.getByRole('link', { name: 'Find a pattern' }).click();
	await expect(page).toHaveURL(/\/docs\/pattern-library$/);
});

test('the agent page copies the command and shows a real answer', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/use-with-your-agent');
	const copy = page.getByRole('button', { name: /Copy|Copied/ }).first();
	await expect(async () => {
		await copy.click();
		await expect(copy).toHaveText(/Copied/, { timeout: 500 });
	}).toPass();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^claude mcp add /);
	await page.getByRole('button', { name: 'Codex' }).click();
	await expect(page.locator('pre').first()).toContainText('[mcp_servers.v10r]');
	await expect(page.locator('pre.answer')).toContainText('Toasts');
});

test('a newcomer finds "file upload" by typing it', async ({ page }) => {
	await page.goto('/docs/pattern-library');
	const search = page.getByRole('searchbox', { name: 'What do you need?' });
	const first = page.locator('ul.cards article').first();
	await expect(async () => {
		await search.fill('');
		await search.fill('file upload');
		await expect(first.getByRole('heading')).toContainText(/upload/i, { timeout: 1000 });
	}).toPass();
	await first.getByRole('link', { name: /^Use it/ }).click();
	await expect(page).toHaveURL(/#use-it$/);
	await expect(page.locator('#use-it')).toBeInViewport();
});

test('filters narrow the patterns and clear again', async ({ page }) => {
	await page.goto('/docs/pattern-library');
	const speed = page.getByRole('button', { name: 'Speed' });
	await expect(async () => {
		if ((await speed.getAttribute('aria-pressed')) !== 'true') await speed.click();
		await expect(speed).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
	}).toPass();
	await expect(page.locator('section h2')).toHaveCount(0);
	await page.getByRole('button', { name: 'Clear' }).click();
	await expect(page.locator('section h2')).toHaveCount(7);
});

test('the menu is open and readable on a first visit at 1366 pixels, and stays closed once closed', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto('/');
	const name = page.locator('nav').getByText('Showcases', { exact: true }).first();
	await expect(name).toBeVisible();
	const close = page.getByRole('button', { name: 'Close menu' });
	await expect(async () => {
		await close.click({ timeout: 1000 });
		await expect(page.getByRole('button', { name: 'Keep menu open' })).toBeAttached({ timeout: 1000 });
	}).toPass();
	await page.mouse.move(900, 400);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Keep menu open' })).toBeAttached();
});

for (const path of [
	'/tour',
	'/use-with-your-agent',
	'/docs/pattern-library',
	'/docs/pattern-library/toasts',
	'/ru/tour',
	'/ru/use-with-your-agent',
	'/ru/docs/pattern-library',
	'/de',
]) {
	test(`${path} fits a phone without sideways scrolling`, async ({ page }) => {
		await page.setViewportSize(PHONE);
		await page.goto(path);
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(overflow).toBeLessThanOrEqual(0);
	});
}

test('the menu leads to Patterns, and the footer to the blog', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto('/docs/pattern-library/toasts');
	const menu = page.getByRole('navigation', { name: 'Main navigation' });
	await expect(menu.getByRole('listitem')).toHaveText([
		'Home',
		'Patterns',
		'Showcases',
		'Foundation',
		'Workflows',
		'Studio',
		'Trends',
	]);
	await expect(menu.locator('[aria-current="page"]')).toHaveText('Patterns');
	await expect(page.locator('footer').getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog');
});

test('the former Docs address opens Patterns, whose tabs lead to the documents', async ({ page }) => {
	await page.goto('/docs');
	await expect(page).toHaveURL(/\/docs\/pattern-library$/);
	const tabs = page.getByRole('navigation', { name: 'Patterns', exact: true });
	for (const name of ['Principles', 'Stack', 'Blueprint']) {
		await tabs.getByRole('link', { name }).click();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
		await expect(tabs.locator('[aria-current="page"]')).toHaveText(name);
	}
	await page.getByText('Across the app').click();
	await page.getByRole('link', { name: 'System Abstraction' }).click();
	await expect(page).toHaveURL(/\/docs\/system-abstraction$/);
});

test('a pattern page opens with plain words and keeps the full record closed', async ({ page }) => {
	await page.goto('/docs/pattern-library/toasts');
	await expect(page.getByRole('heading', { name: 'Use it', exact: true })).toBeVisible();
	const code = page.getByRole('heading', { name: 'Code', exact: true });
	await expect(code).toBeHidden();
	await page.getByText('The full record, in English').click();
	await expect(code).toBeVisible();
});
