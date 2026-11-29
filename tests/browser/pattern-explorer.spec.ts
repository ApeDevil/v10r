import { expect, type Page, test } from '@playwright/test';

/**
 * `/docs/pattern-library/explorer`: the human Pattern Explorer (POE Slice 6). The URL is the state,
 * so every step is a link or a GET form; these checks drive it as a reader would and compare what
 * the page says with what it claims to read (the registry's counts, the planner's plan).
 */

const EXPLORER = '/docs/pattern-library/explorer';
const finderCount = (page: Page) => page.locator('.finder p[aria-live]');
const results = (page: Page) => page.locator('.finder .results > li');
const perspective = (page: Page, label: string) =>
	page.getByRole('navigation', { name: 'Perspectives' }).getByRole('link', { name: label, exact: true });

test('the overview shows hubs and a paged finder over every record', async ({ page }) => {
	await page.goto(EXPLORER);
	await expect(page.getByRole('heading', { name: 'Start from a hub' })).toBeVisible();
	const text = (await finderCount(page).textContent()) ?? '';
	const [, matched, total] = text.match(/(\d+) of (\d+) records/) ?? [];
	expect(Number(total)).toBeGreaterThan(100);
	expect(matched).toBe(total);
	// Progressive disclosure: a page of results, then "Show all".
	await expect(results(page)).toHaveCount(24);
	await page.getByRole('link', { name: `Show all ${total}` }).click();
	await expect(results(page)).toHaveCount(Number(total));
});

test('search ranks, filters narrow, and the counts agree with the list', async ({ page }) => {
	await page.goto(EXPLORER);
	const search = page.getByRole('search');
	await search.getByRole('searchbox').fill('background jobs');
	await search.getByRole('button', { name: 'Search' }).click();
	await expect(page).toHaveURL(/q=background\+jobs/);
	await expect(finderCount(page)).toContainText('match “background jobs”');
	await expect(results(page).first()).toBeVisible();
	await page.getByRole('navigation', { name: 'Filters' }).getByRole('link', { name: 'principle', exact: true }).click();
	await expect(page).toHaveURL(/kind=principle/);
	const text = (await finderCount(page).textContent()) ?? '';
	const matched = Number(text.match(/(\d+) of/)?.[1]);
	await expect(results(page)).toHaveCount(Math.min(matched, 24));
	for (const meta of await page.locator('.finder .results .record-meta').allTextContents())
		expect(meta).toContain('principle');
});

test('changing the perspective keeps the selection, the search and the filters', async ({ page }) => {
	await page.goto(`${EXPLORER}?q=retrieval&kind=pattern`);
	await page.locator('.finder .results a.record').first().click();
	const id = new URL(page.url()).searchParams.get('id');
	expect(id).toBeTruthy();
	const title = (await page.locator('header.focus h2').textContent())?.trim();
	for (const label of ['Taxonomy', 'Dependencies', 'Evidence', 'Adoption', 'Composition']) {
		await perspective(page, label).click();
		const url = new URL(page.url());
		expect(url.searchParams.get('id')).toBe(id);
		expect(url.searchParams.get('q')).toBe('retrieval');
		expect(url.searchParams.get('kind')).toBe('pattern');
		await expect(page.locator('header.focus h2')).toHaveText(title ?? '');
		await expect(perspective(page, label)).toHaveAttribute('aria-current', 'page');
	}
});

test('composition lists each constituent once and navigates between records', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=composition`);
	const made = page.locator('section', { has: page.getByRole('heading', { name: /^Made of/ }) }).locator('a.record');
	const ids = await made.locator('code').allTextContents();
	expect(ids.length).toBeGreaterThan(0);
	expect(new Set(ids).size).toBe(ids.length);
	await made.first().click();
	await expect(page).toHaveURL(new RegExp(`id=${ids[0]}`));
	await expect(page.locator('header.focus code').first()).toHaveText(ids[0]);
});

test('evidence keeps maturity and health apart and every check is inspectable', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=evidence`);
	const header = page.locator('header.focus');
	await expect(header).toContainText('maturity:');
	await expect(header).toContainText('health:');
	const checks = page.locator('details.check');
	expect(await checks.count()).toBeGreaterThan(0);
	await checks.first().locator('summary').click();
	await expect(checks.first()).toHaveAttribute('open', '');
	await expect(checks.first().locator('dt', { hasText: 'Covers' })).toBeVisible();
});

test('adoption shows the planner’s plan for the record', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=adoption`);
	await expect(page.getByText('recommend_emulation_plan')).toBeVisible();
	await expect(page.locator('main.detail ol li').first()).toBeVisible();
});

test('on a phone the selected record comes before the finder, with no horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${EXPLORER}?id=layered-rag&view=dependencies`);
	const detail = await page.locator('main.detail').boundingBox();
	const finder = await page.locator('aside.finder').boundingBox();
	expect(detail && finder && detail.y < finder.y).toBe(true);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
