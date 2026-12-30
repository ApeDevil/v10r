import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

test.use({ actionTimeout: 10_000 });

const drawer = (page: Page) => page.getByTestId('tribe');
const entry = (page: Page, name: string | RegExp = /^(Tribe|Племя)/) =>
	page.getByRole('main').getByRole('button', { name });

async function openShowcase(page: Page, locale = '') {
	const sent: string[] = [];
	page.on('request', (request) => /\/api\/tribe/.test(request.url()) && sent.push(request.url()));
	await page.goto(`${locale}/showcases/tribe`, { waitUntil: 'load' });
	return sent;
}

async function openTribe(page: Page) {
	await expect(async () => {
		await entry(page).click({ timeout: 2_000 });
		await expect(drawer(page)).toHaveAttribute('aria-busy', 'false', { timeout: 3_000 });
	}).toPass();
}

async function closeTribe(page: Page) {
	await page.keyboard.press('Escape');
	await expect(drawer(page)).toHaveCount(0);
}

const postBy = (page: Page, name: string) => drawer(page).getByRole('article', { name: `Comment by ${name}` });

test('says that its members are invented, beside the seed and on every invented name', async ({ page }) => {
	const sent = await openShowcase(page);
	await expect(page.getByText('All members here are invented.')).toBeVisible();
	await openTribe(page);
	const names = await drawer(page).getByRole('article').locator('strong').allTextContents();
	expect(names.length).toBeGreaterThan(3);
	expect(names.filter((name) => name !== 'You' && !name.endsWith('(invented)'))).toEqual([]);
	expect(sent).toEqual([]);
});

test('takes a comment and a rating without a request, and forgets both after a reload', async ({ page }) => {
	const sent = await openShowcase(page);
	await openTribe(page);
	const tribe = drawer(page);
	await tribe.getByRole('textbox', { name: 'Your comment' }).fill('I like the ending');
	await tribe.getByRole('button', { name: 'Post', exact: true }).click();
	await expect(tribe.getByText('I like the ending')).toBeVisible();

	await tribe.getByRole('button', { name: 'Rate', exact: true }).click();
	await tribe.getByRole('radio', { name: '4 out of 5' }).click();
	await tribe.getByRole('textbox', { name: /Critique or praise/ }).fill('Short and good');
	await tribe.getByRole('button', { name: 'Save rating' }).click();
	await expect(tribe.getByRole('button', { name: /Your rating: 4 out of 5/ })).toBeVisible();
	await tribe.getByRole('button', { name: 'Critiques', exact: true }).click();
	const critiques = tribe.getByRole('list', { name: 'Critiques' });
	await expect(critiques.getByText('Short and good')).toBeVisible();
	await expect(critiques.getByRole('button', { name: 'Report this critique' })).toHaveCount(3);

	await page.reload({ waitUntil: 'load' });
	await openTribe(page);
	await expect(drawer(page)).toContainText('The warm chair gave me goosebumps');
	await expect(drawer(page).getByText('I like the ending')).toHaveCount(0);
	expect(sent).toEqual([]);
});

test('closes itself with the tenth vote for 18, and opens for a proven age', async ({ page }) => {
	const sent = await openShowcase(page);
	await openTribe(page);
	const tribe = drawer(page);
	await tribe.getByRole('button', { name: 'Suggest an age level' }).click();
	await tribe.getByRole('radio', { name: /18/ }).click();
	await tribe.locator('[data-tribe-action=age] button[type=submit]').click();
	await expect(tribe).toContainText('Not shown because of your age');
	await expect(tribe.getByRole('article')).toHaveCount(0);
	await closeTribe(page);

	await page.getByRole('switch', { name: /A verification service has proven/ }).click();
	await openTribe(page);
	await expect(tribe.getByRole('article').first()).toBeVisible();
	expect(sent).toEqual([]);
});

test('hides a post with the third report, and takes one appeal about the own hidden post', async ({ page }) => {
	const sent = await openShowcase(page);
	await openTribe(page);
	const advert = postBy(page, 'Rex (invented)');
	await advert.getByRole('button', { name: 'Report this post' }).click();
	const report = page.getByRole('dialog', { name: 'Report this post' });
	await report.getByRole('radio', { name: 'Spam or advertising' }).click();
	await report.getByRole('button', { name: 'Send report' }).click();
	await expect(report).toContainText('your report has arrived');
	await page.keyboard.press('Escape');
	await expect(advert).toContainText('This comment is not shown.');

	await postBy(page, 'You').getByRole('button', { name: 'Why is this hidden?' }).click();
	const reason = page.getByRole('dialog', { name: 'Why is this hidden?' });
	await expect(reason).toContainText('Spam or advertising');
	await reason.getByRole('textbox').fill('It was a joke');
	await reason.getByRole('button', { name: 'Send appeal' }).click();
	await expect(reason).toContainText('Your appeal has arrived');
	expect(sent).toEqual([]);
});

test('tells a follower once until the next visit', async ({ page }) => {
	await openShowcase(page);
	await openTribe(page);
	await drawer(page).getByRole('button', { name: 'Follow', exact: true }).click();
	await expect(drawer(page).getByRole('button', { name: 'Unfollow' })).toBeVisible();
	await closeTribe(page);
	const write = page.getByRole('button', { name: 'Let an invented member write' });
	await write.click();
	await expect(page.getByText('One notice for you')).toBeVisible();
	await write.click();
	await expect(page.getByText('no second notice')).toBeVisible();
	await openTribe(page);
	await closeTribe(page);
	await write.click();
	await expect(page.getByText('One notice for you')).toBeVisible();
});

test('carries the name an app gives it, reads without an account, and starts again', async ({ page }) => {
	await openShowcase(page);
	await openTribe(page);
	await closeTribe(page);
	await page.getByRole('textbox', { name: 'Name of the community in this app' }).fill('Reading circle');
	await page.getByRole('switch', { name: 'You are signed in' }).click();
	await entry(page, /^Reading circle/).click();
	await expect(page.getByRole('dialog', { name: 'Reading circle' })).toBeVisible();
	await expect(drawer(page).getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
	await expect(drawer(page).getByRole('textbox')).toHaveCount(0);
	await closeTribe(page);
	await page.getByRole('button', { name: 'Start again' }).click();
	await expect(entry(page)).toBeVisible();
	await expect(page.getByRole('switch', { name: 'You are signed in' })).toBeChecked();
});

for (const [locale, words] of [
	['/de', 'Alle Mitglieder hier sind erfunden.'],
	['/ru', 'Все участники здесь вымышлены.'],
] as const) {
	test(`fits a phone at ${locale}`, async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await openShowcase(page, locale);
		await expect(page.getByText(words)).toBeVisible();
		await openTribe(page);
		await expect(drawer(page).getByRole('article').first()).toBeVisible();
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		expect(overflow).toBeLessThanOrEqual(0);
	});
}
