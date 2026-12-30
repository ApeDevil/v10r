import { expect, type Page, test } from '@playwright/test';

const PHONE = { width: 375, height: 812 };
const LANGUAGES = [
	{ path: '/trends', next: 'Next year', empty: 'No forecast falls in this period.' },
	{ path: '/de/trends', next: 'Nächstes Jahr', empty: 'In diesen Zeitraum fällt keine Prognose.' },
	{ path: '/ru/trends', next: 'Следующий год', empty: 'На этот период прогнозов нет.' },
];

const open = async (page: Page, path: string, now: string) => {
	await page.clock.setFixedTime(new Date(now));
	await page.goto(path);
	await expect(page.locator('.periods[data-scripted]')).toBeAttached();
};

test('the years follow the reader’s own date across the new year', async ({ page }) => {
	await open(page, '/trends', '2026-12-31T12:00:00');
	const chosen = page.locator('.horizons [aria-current]');
	await expect(chosen).toContainText('Next year');
	await expect(chosen).toContainText('2027');
	await expect(page.locator('.horizons a[href="#next-ten-years"]')).toContainText('2036');
	await expect(page.getByText('Nothing new in the last seven days.')).toHaveCount(0);

	await open(page, '/trends', '2027-01-08T12:00:00');
	await expect(chosen).toContainText('This year');
	await expect(chosen).toContainText('2027');
	await expect(page.locator('.horizons a[href="#next-ten-years"]')).toContainText('2037');
	await expect(page.getByText('Nothing new in the last seven days.')).toBeVisible();
});

test('a forecast whose deadline passed without an outcome is called unresolved', async ({ page }) => {
	await open(page, '/trends', '2028-01-02T12:00:00');
	await expect(page.locator('section[aria-labelledby="record"]')).toContainText('Deadline passed, outcome unknown');
	await expect(page.locator('section[aria-labelledby="record"]')).toContainText('Chrome ships WebMCP');
});

test('periods, reasons and sources open from the keyboard', async ({ page }) => {
	await open(page, '/trends', '2026-12-31T12:00:00');
	await page.locator('.horizons a[href="#next-year"]').focus();
	await page.keyboard.press('Tab');
	await expect(page.locator('.horizons a[href="#next-five-years"]')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.locator('#next-five-years')).toBeVisible();
	await expect(page.locator('#next-year')).toBeHidden();
	await expect(page.locator('#next-five-years')).toContainText('A second browser engine ships the same Prompt API');

	const article = page.locator('article#webmcp');
	const sources = article.locator('ol a').first();
	await expect(sources).toBeHidden();
	await article.locator('summary').focus();
	await page.keyboard.press('Enter');
	await expect(sources).toBeVisible();
	await expect(article).toContainText('What would settle it');
});

test('a link to a technology opens its reasons', async ({ page }) => {
	await open(page, '/trends#webmcp', '2026-12-31T12:00:00');
	await expect(page.locator('article#webmcp ol a').first()).toBeVisible();
});

test('an edition stays readable at its own address', async ({ page }) => {
	await open(page, '/trends', '2026-12-31T12:00:00');
	await page.locator('section[aria-labelledby="editions"] li a').last().click();
	await expect(page).toHaveURL(/\/trends\/2026-12-30$/);
	await expect(page.locator('article')).toHaveCount(8);
});

for (const { path, next, empty } of LANGUAGES) {
	test(`${path} fits a phone and says so when a period is empty`, async ({ page }) => {
		await page.setViewportSize(PHONE);
		await open(page, path, '2026-12-31T12:00:00');
		await expect(page.locator('.horizons [aria-current]')).toContainText(next);
		await page.locator('.horizons a[href="#this-year"]').click();
		await expect(page.locator('#this-year')).toHaveText(empty);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
	});
}

test('without script the page still shows the forecasts and the chosen period', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('/trends');
	await expect(page.locator('#next-year')).toBeVisible();
	await page.goto('/trends#next-ten-years');
	await expect(page.locator('#next-ten-years')).toBeVisible();
	await expect(page.locator('#next-year')).toBeHidden();
	await context.close();
});
