import { expect, type Page, test } from '@playwright/test';

const SECTIONS = [
	{ path: '/cost-efficiency#budgets', perspective: '#contracts', section: '#budgets', text: 'Provider' },
	{ path: '/cost-efficiency#units', perspective: '#evidence', section: '#units', text: '12 Dec' },
	{ path: '/scalability#pressure', perspective: null, section: '#pressure', text: 'model-inference-showcase' },
	{ path: '/assurance#criticality', perspective: '#risk', section: '#criticality', text: 'Hosting spend is capped' },
] as const;

async function shows(page: Page, entry: (typeof SECTIONS)[number]) {
	if (entry.perspective) await expect(page.locator(entry.perspective)).toBeVisible();
	await expect(page.locator(entry.section)).toBeVisible();
	await expect(page.locator(entry.section)).toContainText(entry.text);
}

test('each teaching section deep-links into its perspective and hydrates without errors', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	for (const entry of SECTIONS) {
		await page.goto(entry.path);
		await shows(page, entry);
	}
	expect(errors).toEqual([]);
});

test('the sections read without script, in every locale', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	for (const entry of SECTIONS) {
		await page.goto(entry.path);
		await shows(page, entry);
	}
	await page.goto('/de/scalability#pressure');
	await expect(page.locator('#pressure')).toContainText('vorbereitet');
	await page.goto('/ru/assurance#criticality');
	await expect(page.locator('#criticality')).toContainText('Финансовая безопасность');
	await context.close();
});

test('a phone reads every section without sideways scrolling of the page', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
	const page = await context.newPage();
	for (const entry of SECTIONS) {
		await page.goto(entry.path);
		await shows(page, entry);
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(overflow, entry.path).toBeLessThanOrEqual(1);
	}
	await context.close();
});
