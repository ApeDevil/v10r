import { expect, test } from '@playwright/test';

const PAGE = '/showcases/lexicon';

test('reads a typed request in the browser with the shared resolver, and only loads it once asked', async ({
	page,
}) => {
	const errors: string[] = [];
	const sources: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (/\/lexicon[^/]*\.json$/.test(url.pathname) && url.search === '') sources.push(url.pathname);
	});
	await page.goto(PAGE);
	await expect(page.locator('.examples .reading')).toHaveCount(8);
	expect(sources).toEqual([]);

	const field = page.getByLabel('Request');
	await field.fill('throttle the sign in');
	const live = page.locator('.live');
	await expect(live).toContainText('Resolved');
	await expect(live).toContainText('Rate limiting');
	await expect(live.locator('mark.phrase')).toHaveText(['throttle', 'sign in']);
	expect(sources).toHaveLength(1);

	await field.fill('Übersetzung ohne Ratenbegrenzung');
	await expect(live.locator('.link.negated .written')).toHaveText('Ratenbegrenzung');
	await expect(live.locator('.link').first()).toContainText('equivalent');

	await field.fill('quantum banana');
	await expect(live).toContainText('Unknown');

	await field.fill(Array.from({ length: 65 }, () => 'a').join(' '));
	await expect(live).toContainText('Refused');
	await expect(live).toContainText('Over 64 words');

	await page.getByRole('button', { name: 'object storage for uploads' }).click();
	await expect(field).toHaveValue('object storage for uploads');
	await expect(live).toContainText('Ambiguous');
	await expect(live).toContainText('declared in the lexicon');
	await live.locator('summary').first().click();
	await expect(live.locator('details').first()).toContainText('object storage');
	expect(errors).toEqual([]);
});

test('a context orders the candidates of an ambiguity and never resolves it', async ({ page }) => {
	await page.goto(PAGE);
	const field = page.getByLabel('Request');
	await field.fill('object storage');
	const live = page.locator('.live');
	await expect(live).toContainText('Ambiguous');
	await page.getByLabel('Context (optional)').click();
	await page.getByRole('option', { name: 'Databases' }).click();
	await expect(live).toContainText('Ambiguous');
	await expect(live).toContainText('Context of this request: databases');
});

test('reads without script: every example reading is in the document', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(`/de${PAGE}`);
	await expect(page.locator('.examples .reading')).toHaveCount(8);
	await expect(page.locator('.examples')).toContainText('Mehrdeutig');
	await expect(page.locator('.examples')).toContainText('Ratenbegrenzung');
	await context.close();
});

for (const [name, viewport] of [
	['phone', { width: 360, height: 780 }],
	['desktop', { width: 1280, height: 900 }],
] as const)
	test(`fits on a ${name}: no sideways scroll`, async ({ browser }) => {
		const context = await browser.newContext({ viewport, isMobile: name === 'phone', hasTouch: name === 'phone' });
		const page = await context.newPage();
		await page.goto(PAGE);
		await page.getByLabel('Request').fill('Ratenbegrenzung für die Anmeldung');
		await expect(page.locator('.live')).toContainText('Resolved');
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(overflow).toBeLessThanOrEqual(1);
		await context.close();
	});
