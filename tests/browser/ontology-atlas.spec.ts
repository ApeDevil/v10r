import { expect, type Page, test } from '@playwright/test';

/**
 * `/ontology`: the Ontology Atlas. One ontology drawn five ways; these checks hold the drawings to
 * each other (the same records and relationships in every perspective), to the URL (the perspective,
 * the selection and the finder each change alone) and to the reader (travel, focus, a phone).
 */

const ATLAS = '/ontology';
const STAGE = ['strata', 'wheel', 'plate', 'constellation'] as const;
const records = (page: Page) => page.locator('svg.stage a.record');
const lines = (page: Page) => page.locator('svg.stage path.relationship');
const switchTo = (page: Page, label: string) =>
	page.getByRole('navigation', { name: 'Atlas perspectives' }).getByRole('link', { name: label });
const place = (page: Page, id: string) =>
	page.locator(`svg.stage a.record[data-id="${id}"]`).evaluate((node) => (node as HTMLElement).style.transform);

test('every stage perspective draws the same records and relationships', async ({ page }) => {
	const seen: { ids: string[]; lines: number }[] = [];
	for (const perspective of STAGE) {
		await page.goto(`${ATLAS}?perspective=${perspective}`);
		await expect(page.locator('svg.stage')).toHaveAttribute('data-perspective', perspective);
		const ids = await records(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-id') ?? ''));
		seen.push({ ids: [...ids].sort(), lines: await lines(page).count() });
		expect(new Set(ids).size).toBe(ids.length);
	}
	for (const drawing of seen) expect(drawing).toEqual(seen[0]);
	expect(seen[0].ids.length).toBeGreaterThan(100);
	expect(seen[0].lines).toBeGreaterThan(100);
});

test('a change of perspective moves each record and keeps the selection, the search and the filters', async ({
	page,
}) => {
	await page.goto(`${ATLAS}?perspective=strata&id=layered-rag&q=retrieval&kind=pattern`);
	const stage = page.locator('svg.stage');
	const matched = await page.locator('svg.stage a.record.match').count();
	let before = await place(page, 'layered-rag');
	for (const label of ['Wheel', 'Plate', 'Constellation', 'Strata']) {
		await switchTo(page, label).click();
		await expect(stage).toHaveAttribute('data-perspective', label.toLowerCase());
		const url = new URL(page.url());
		expect(url.searchParams.get('id')).toBe('layered-rag');
		expect(url.searchParams.get('q')).toBe('retrieval');
		expect(url.searchParams.get('kind')).toBe('pattern');
		// The same element, moved: the record travels instead of being redrawn.
		const after = await place(page, 'layered-rag');
		expect(after).not.toBe(before);
		before = after;
		await expect(page.locator('svg.stage a.record.selected')).toHaveAttribute('data-id', 'layered-rag');
		await expect(page.locator('svg.stage a.record.match')).toHaveCount(matched);
		await expect(page.locator('aside.card h2')).toBeVisible();
	}
});

test('selecting a record lights its relationships, and Anatomy opens it and leads back', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=wheel`);
	await page.locator('svg.stage a.record[data-id="layered-rag"]').focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/id=layered-rag/);
	expect(await page.locator('svg.stage path.relationship.hot').count()).toBeGreaterThan(0);
	await page.getByRole('link', { name: 'Open anatomy' }).click();
	await expect(page).toHaveURL(/\/ontology\/layered-rag\?from=wheel/);
	await expect(page.locator('.specimen')).toBeVisible();
	await page.getByRole('link', { name: 'Back to Wheel' }).click();
	await expect(page.locator('svg.stage')).toHaveAttribute('data-perspective', 'wheel');
	await expect(page.locator('svg.stage a.record.selected')).toHaveAttribute('data-id', 'layered-rag');
});

test('the relationship types drawn are a choice of their own', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=strata`);
	const all = await lines(page).count();
	await page
		.getByRole('navigation', { name: 'Filters' })
		.getByRole('link', { name: 'references', exact: true })
		.click();
	await expect(page).toHaveURL(/rel=/);
	await expect(page.locator('svg.stage path.relationship.references')).toHaveCount(0);
	expect(await lines(page).count()).toBeLessThan(all);
});

test('Anatomy without a record offers every record, and the chosen perspective is remembered', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=constellation`);
	await page.goto(ATLAS);
	await expect(page.locator('svg.stage')).toHaveAttribute('data-perspective', 'constellation');
	await page.goto(`${ATLAS}?perspective=anatomy`);
	await expect(page.getByRole('heading', { name: 'Choose a record to open' })).toBeVisible();
	await page.locator('section.filed li a').first().click();
	await expect(page).toHaveURL(/\/ontology\/[a-z0-9-]+\?from=constellation/);
});

test('on a phone the Plate is the list, with no horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto(`${ATLAS}?perspective=plate`);
	await expect(page.locator('svg.stage')).toBeHidden();
	await expect(page.locator('section.filed li a').first()).toBeVisible();
	for (const perspective of ['strata', 'plate']) {
		await page.goto(`${ATLAS}?perspective=${perspective}&id=layered-rag`);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
	}
});
