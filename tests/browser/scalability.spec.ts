import { expect, test } from '@playwright/test';

/**
 * The Scalability page (`/scalability`): a prerendered file whose bottleneck laboratory computes in
 * the browser. These specs prove the first picture arrives without the model, that the model loads
 * only on the first change and then answers every change without a request to the site's server,
 * that overload and mitigation move what the page says, and that the page still reads without
 * script. They run against a production build (`.vercel/output/static` behind a static server, or
 * the build preview); the dev server works too.
 */

const PAGE = '/scalability';

/** Requests a change may cause: the page's own lazily loaded code, and the site-wide landing ping (once a visit). */
const allowed = (url: string) => url.includes('/_app/immutable/') || url.includes('/api/analytics/journey/landing');

test('the first picture needs no model; the first change loads it, and no change calls the server', async ({
	page,
}) => {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));

	await page.goto(PAGE);
	const verdict = page.locator('#laboratory [aria-live="polite"]');
	await expect(verdict).toContainText('Current Velociraptor (hybrid)');
	await expect(verdict).toContainText('Neon Free compute');
	// The shell's own start-up requests (search shard, landing ping) settle first;
	// only what follows a change in the laboratory is counted.
	await page.waitForLoadState('networkidle');
	const before = requests.length;

	await page.getByRole('button', { name: '×100' }).click();
	await expect(verdict).toContainText('Already binding');
	await expect(page.locator('#laboratory table').first()).toContainText('Remove work');
	const after = requests.slice(before);
	expect(after.filter((url) => !allowed(url))).toEqual([]);

	await page.getByRole('button', { name: 'Independently scaled platform' }).click();
	await expect(verdict).toContainText('Independently scaled platform');
	await expect(page.locator('#laboratory tr[data-row="horizontal-scaling"]')).not.toContainText('No standing hosts');
	expect(requests.slice(before).filter((url) => !allowed(url))).toEqual([]);
	expect(errors).toEqual([]);
});

test('a refused setting is named, not clamped, and the six perspectives follow the setting', async ({ page }) => {
	await page.goto(`${PAGE}#capacity`);
	await expect(page.locator('#capacity')).toBeVisible();
	await page.getByLabel('Busiest hour ÷ average hour').fill('0.5');
	await expect(page.locator('#laboratory [aria-live="polite"]')).toContainText('peakToAverage');
	await page.getByLabel('Busiest hour ÷ average hour').fill('6');
	await page.getByRole('button', { name: 'Minimal static' }).click();
	await expect(page.locator('#capacity')).toContainText('CDN requests');
	await page.getByRole('link', { name: 'Resilience' }).click();
	await expect(page.locator('#resilience')).toBeVisible();
	await expect(page.locator('#capacity')).toBeHidden();
	await expect(page.locator('#resilience')).toContainText('unsupported');
});

test('without script the page still shows the spectrum, the first picture and the chosen perspective', async ({
	browser,
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(`${PAGE}#evolution`);
	await expect(page.locator('#spectrum li[data-arch]')).toHaveCount(6);
	await expect(page.locator('#evolution')).toBeVisible();
	await expect(page.locator('#demand')).toBeHidden();
	await expect(page.locator('#laboratory table').first()).toContainText('As configured');
	await context.close();
});

test('a phone reads it without sideways scrolling of the page', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
	const page = await context.newPage();
	await page.goto(`/de${PAGE}`);
	await expect(page.locator('h1')).toContainText('Maßstabsgerechte Architektur');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await context.close();
});
