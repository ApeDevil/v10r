import { expect, test } from '@playwright/test';

const PAGE = '/assurance';

test('the five perspectives are tabs on one file: fragments deep-link, and a section link opens its tab', async ({
	page,
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(PAGE);
	await expect(page.locator('#distinctions')).toBeVisible();
	await expect(page.locator('#risk')).toBeHidden();
	await page.locator('nav a[href="#risk"]').click();
	await expect(page.locator('#risk')).toBeVisible();
	await expect(page.locator('#distinctions')).toBeHidden();
	await expect(page.locator('nav a[href="#risk"]')).toHaveAttribute('aria-current', 'true');
	await page.goto(`${PAGE}#guide-heading`);
	await expect(page.locator('#risk')).toBeVisible();
	await expect(page.locator('#guide-heading')).toBeVisible();
	await page.goto(`/de${PAGE}#formal`);
	await expect(page.locator('#formal')).toBeVisible();
	await expect(page.locator('#formal')).toContainText('Wann nicht');
	expect(errors).toEqual([]);
});

test('reads without script: the fragment alone chooses the perspective', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(PAGE);
	await expect(page.locator('#distinctions')).toBeVisible();
	await expect(page.locator('#evidence')).toBeHidden();
	await page.goto(`${PAGE}#evidence`);
	await expect(page.locator('#evidence')).toBeVisible();
	await expect(page.locator('#evidence')).toContainText('Maturity is not proof');
	await expect(page.locator('#distinctions')).toBeHidden();
	await context.close();
});

for (const [name, viewport] of [
	['phone', { width: 360, height: 780 }],
	['desktop', { width: 1280, height: 900 }],
] as const)
	test(`fits on a ${name}: no sideways scroll outside its tables`, async ({ browser }) => {
		const context = await browser.newContext({ viewport, isMobile: name === 'phone', hasTouch: name === 'phone' });
		const page = await context.newPage();
		await page.goto(`${PAGE}#risk`);
		await expect(page.locator('#risk')).toBeVisible();
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(overflow).toBeLessThanOrEqual(1);
		await expect(page.locator('nav a[aria-current="true"] .name')).toBeVisible();
		await context.close();
	});

test('Risk reads as a matrix and a bow-tie, deep-linked without script', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(`${PAGE}#proportion`);
	await expect(page.locator('#risk')).toBeVisible();
	const matrix = page.locator('#proportion table');
	await expect(matrix.getByRole('rowheader', { name: 'Mathematical proof' })).toBeVisible();
	await expect(matrix.getByRole('rowheader', { name: 'Residual risk, stated' })).toBeVisible();
	await expect(matrix.locator('td[data-mark="added"]')).toHaveCount(5);
	await page.goto(`/de${PAGE}#bow-tie`);
	await expect(page.locator('#bow-tie [data-side="event"]')).toContainText('Gemessene Kosten');
	await context.close();
});
