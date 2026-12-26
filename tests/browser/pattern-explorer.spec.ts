import { expect, type Page, test } from '@playwright/test';

/**
 * The Pattern Explorer, at home in the Ontology Atlas. `/docs/pattern-library/explorer` is the
 * address pattern pages, agent skills and the MCP App link to; it redirects permanently, a selected
 * record to its Anatomy (`/ontology/<id>`) and the finder to the Atlas (`/ontology`). Every check
 * starts from the old address, as those links do, and drives the page as a reader would: the URL is
 * the state, so every step is a link or a GET form.
 */

const EXPLORER = '/docs/pattern-library/explorer';
const tally = (page: Page) => page.locator('p.tally');
const filed = (page: Page) => page.locator('section.filed li a');
const perspective = (page: Page, label: string) =>
	page.getByRole('navigation', { name: 'Explorer perspectives' }).getByRole('link', { name: label, exact: true });

test('the old address opens the Atlas with every record in its finder', async ({ page }) => {
	await page.goto(EXPLORER);
	await expect(page).toHaveURL(/\/ontology$/);
	await expect(page.getByRole('heading', { name: 'Ontology', level: 1 })).toBeVisible();
	const total = Number(((await tally(page).textContent()) ?? '').match(/(\d+) records/)?.[1]);
	expect(total).toBeGreaterThan(100);
	await expect(filed(page)).toHaveCount(total);
	await expect(page.locator('svg.stage a.record')).toHaveCount(total);
});

test('search ranks, filters narrow, and the counts agree with the list', async ({ page }) => {
	await page.goto(EXPLORER);
	const search = page.getByRole('search');
	// The page is a file: when it starts to run, it clears a search typed before that.
	await expect(async () => {
		await search.getByRole('searchbox').fill('background jobs');
		await page.waitForTimeout(300);
		await expect(search.getByRole('searchbox')).toHaveValue('background jobs', { timeout: 100 });
	}).toPass();
	await search.getByRole('button', { name: 'Search' }).click();
	await expect(page).toHaveURL(/q=background\+jobs/);
	await expect(tally(page)).toContainText('match “background jobs”');
	await page.getByRole('navigation', { name: 'Filters' }).getByRole('link', { name: 'principle', exact: true }).click();
	await expect(page).toHaveURL(/kind=principle/);
	const matched = Number(((await tally(page).textContent()) ?? '').match(/(\d+) of/)?.[1]);
	await expect(filed(page)).toHaveCount(matched);
	await expect(page.locator('svg.stage a.record.match')).toHaveCount(matched);
	for (const meta of await filed(page).locator('.meta').allTextContents()) expect(meta).toContain('principle');
});

test('a selected record redirects to its anatomy with the perspective, search and filters', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=evidence&q=retrieval&kind=pattern`);
	await expect(page).toHaveURL(/\/ontology\/layered-rag\?/);
	const url = new URL(page.url());
	expect(url.searchParams.get('view')).toBe('evidence');
	expect(url.searchParams.get('q')).toBe('retrieval');
	expect(url.searchParams.get('kind')).toBe('pattern');
	await expect(perspective(page, 'Evidence')).toHaveAttribute('aria-current', 'page');
});

test('changing the Explorer perspective keeps the record, the search and the filters', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&q=retrieval&kind=pattern`);
	// No reading is open until one is asked for: the anatomy already shows the record's structure.
	await expect(page.getByRole('navigation', { name: 'Explorer perspectives' }).locator('a[aria-current]')).toHaveCount(
		0,
	);
	const title = (await page.getByRole('heading', { level: 1 }).textContent())?.trim();
	for (const label of ['Taxonomy', 'Dependencies', 'Evidence', 'Adoption', 'Composition']) {
		await perspective(page, label).click();
		await expect(perspective(page, label)).toHaveAttribute('aria-current', 'page');
		const url = new URL(page.url());
		expect(url.pathname).toMatch(/\/ontology\/layered-rag$/);
		expect(url.searchParams.get('q')).toBe('retrieval');
		expect(url.searchParams.get('kind')).toBe('pattern');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(title ?? '');
	}
});

test('composition lists each constituent once and navigates between records', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=composition`);
	const made = page
		.locator('section.reading section', { has: page.getByRole('heading', { name: /^Made of/ }) })
		.locator('a.record');
	await expect(made.first()).toBeVisible();
	const ids = await made.locator('code').allTextContents();
	expect(ids.length).toBeGreaterThan(0);
	expect(new Set(ids).size).toBe(ids.length);
	await made.first().click();
	await expect(page).toHaveURL(new RegExp(`/ontology/${ids[0]}\\?`));
	await expect(page.locator('header.plate-label code').first()).toHaveText(ids[0]);
});

test('evidence keeps maturity and health apart and every check is inspectable', async ({ page }) => {
	await page.goto(`${EXPLORER}?id=layered-rag&view=evidence`);
	const header = page.locator('header.plate-label');
	await expect(header.getByRole('list', { name: 'Maturity, derived from evidence' })).toBeVisible();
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
	await expect(page.locator('section.reading ol li').first()).toBeVisible();
});

test('on a phone the record reads top to bottom with no horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${EXPLORER}?id=layered-rag&view=dependencies`);
	const specimen = await page.locator('.specimen').boundingBox();
	const reading = await page.locator('section.reading').boundingBox();
	expect(specimen && reading && specimen.y < reading.y).toBe(true);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('a record with a guarantee no check covers keeps the page that was sent', async ({ page }) => {
	const redrawn: string[] = [];
	page.on('console', (message) => {
		if (message.text().includes('hydration')) redrawn.push(message.text());
	});
	await page.goto('/ontology/comment-free-codebase?view=evidence');
	const uncovered = page.locator('[data-reading="evidence"] ul.invariants li').filter({ hasNotText: / · (by|gap)/ });
	await expect(uncovered.first()).toBeVisible();
	await expect(perspective(page, 'Evidence')).toHaveAttribute('aria-current', 'page');
	expect(redrawn).toEqual([]);
});
