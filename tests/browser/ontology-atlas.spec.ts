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
	const record = page.locator('svg.stage a.record[data-id="layered-rag"]');
	// Before the page runs the record's link opens its anatomy: wait until focus lights it.
	await expect(async () => {
		await record.blur();
		await record.focus();
		await expect(record).toHaveClass(/hot/, { timeout: 500 });
	}).toPass();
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
	// The filters are folded under Refine until a reader asks for them.
	await expect(page.getByRole('navigation', { name: 'Filters' })).toBeHidden();
	await page.getByText('Refine', { exact: true }).click();
	await page
		.getByRole('navigation', { name: 'Filters' })
		.getByRole('link', { name: 'references', exact: true })
		.click();
	await expect(page).toHaveURL(/rel=/);
	await expect(page.locator('svg.stage path.relationship.references')).toHaveCount(0);
	expect(await lines(page).count()).toBeLessThan(all);
});

test('a first look starts at the landmarks, and the reader sets the pace', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=strata`);
	const landmarks = page.locator('svg.stage a.record.landmark');
	await expect(landmarks).toHaveCount(3);
	await expect(page.locator('svg.stage a.record.sharp')).toHaveCount(3);
	expect(await page.locator('svg.stage a.record.previewed').count()).toBeGreaterThan(3);
	const pace = page.getByRole('group', { name: 'How much to show' });
	// A click before hydration changes nothing: choose until the control answers.
	const choose = (name: string) =>
		expect(async () => {
			await pace.getByRole('button', { name }).click();
			await expect(pace.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
		}).toPass();
	await choose('Neighbourhood');
	expect(await page.locator('svg.stage a.record.sharp').count()).toBeGreaterThan(3);
	await choose('Everything');
	await expect(page.locator('svg.stage')).not.toHaveClass(/tiered/);
	// The pace is kept per device: a returning reader continues where they left off.
	await page.reload();
	await expect(pace.getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('svg.stage')).not.toHaveClass(/tiered/);
	// A selection is a focus of its own: it and its neighbours sharp, the next ring previewed.
	await page.goto(`${ATLAS}?perspective=strata&id=rate-limiting`);
	await expect(page.locator('svg.stage a.record.selected')).toHaveClass(/sharp/);
	await expect(pace).toHaveCount(0);
});

test('a first visit opens on the Constellation, and the tour walks the landmarks and hands over', async ({ page }) => {
	for (const width of [1280, 390]) {
		await page.context().clearCookies();
		await page.setViewportSize({ width, height: 844 });
		await page.goto(ATLAS);
		await expect(page.locator('svg.stage')).toHaveAttribute('data-perspective', 'constellation');
		await expect(page.locator('svg.stage')).toBeInViewport();
		await page.getByRole('link', { name: /1-minute tour/ }).click();
		await expect(page).toHaveURL(/\/ontology#tour$/);
		const tour = page.getByRole('complementary', { name: 'Tour of the map' });
		await expect(tour.getByRole('heading')).toBeInViewport();
		await expect(page.locator('svg.stage')).not.toHaveClass(/tiered/);
		const names: (string | null)[] = [];
		for (let step = 0; step < 3; step += 1) {
			await tour.getByRole('button', { name: 'Next' }).click();
			const id = await page.locator('svg.stage a.record.selected').getAttribute('data-id');
			names.push(id);
			await expect(tour.getByRole('link', { name: 'Open it' })).toHaveAttribute('href', new RegExp(`/ontology/${id}`));
		}
		expect(new Set(names).size).toBe(3);
		await tour.getByRole('button', { name: 'Next' }).click();
		await tour.getByRole('link', { name: 'Explore the map' }).click();
		await expect(tour).toHaveCount(0);
		await expect(page).toHaveURL(/\/ontology$/);
		await expect(page.locator('svg.stage a.record.landmark')).toHaveCount(3);
	}
});

test('Home leads to the tour, and choosing a record or going back ends it', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: /1-minute tour/ }).click();
	const tour = page.getByRole('complementary', { name: 'Tour of the map' });
	await expect(tour).toBeVisible();
	await page.locator('svg.stage a.record[data-id="layered-rag"]').dispatchEvent('click');
	await expect(page).toHaveURL(/id=layered-rag$/);
	await expect(tour).toHaveCount(0);
	await expect(page.locator('aside.card h2')).toBeVisible();
	await page.goBack();
	await expect(tour).toBeVisible();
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

test('the keyboard reaches every record, zooms the stage and rests it again', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=strata`);
	const viewport = page.locator('svg.stage > g');
	const rest = await viewport.getAttribute('transform');
	const first = records(page).first();
	// Focus lights the record's neighbourhood exactly as hover does (retried until the page is hydrated).
	await expect(async () => {
		await first.blur();
		await first.focus();
		await expect(first).toBeFocused();
		await expect(first).toHaveClass(/hot/, { timeout: 500 });
	}).toPass();
	await page.keyboard.press('+');
	await expect(viewport).not.toHaveAttribute('transform', rest ?? '');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('0');
	await expect(viewport).toHaveAttribute('transform', rest ?? '');
	// Tab moves on to the next record: the stage is not a keyboard trap.
	await page.keyboard.press('Tab');
	await expect(records(page).nth(1)).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/[?&]id=/);
	await expect(page.locator('svg.stage a.record.selected')).toHaveCount(1);
});

test('with reduced motion nothing travels and nothing fades', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${ATLAS}?perspective=strata&id=layered-rag`);
	await switchTo(page, 'Wheel').click();
	await expect(page.locator('svg.stage')).toHaveAttribute('data-perspective', 'wheel');
	const motion = await page.locator('svg.stage a.record[data-id="layered-rag"]').evaluate((node) => {
		const guides = node.closest('svg')?.querySelector('.guides');
		return {
			// The app's global reduced-motion rule leaves a nominal 0.00001s; anything under a frame is still.
			record: Number.parseFloat(getComputedStyle(node).transitionDuration) < 0.001,
			mark: Number.parseFloat(getComputedStyle(node.querySelector('.mark') as Element).transitionDuration) < 0.001,
			guides: guides ? getComputedStyle(guides).animationName : 'missing',
		};
	});
	expect(motion).toEqual({ record: true, mark: true, guides: 'none' });
	await expect(page.locator('svg.stage a.record.selected')).toHaveAttribute('data-id', 'layered-rag');
});

test('a search names how many records match and offers the best one', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=constellation&q=rate+limiting`);
	const tally = page.locator('p.tally').first();
	await expect(tally).toContainText('match “rate limiting”');
	await tally.getByRole('link').first().click();
	await expect(page).toHaveURL(/id=/);
	expect(new URL(page.url()).searchParams.get('q')).toBe('rate limiting');
	await expect(page.locator('aside.card h2')).toBeVisible();
});

test('a selection, the filters and the relationship types are read from the file, and a record links its anatomy', async ({
	page,
}) => {
	await page.goto(`${ATLAS}?perspective=strata&id=rate-limiting&kind=pattern&rel=builds_on`);
	await expect(page.locator('aside.card h2')).toBeVisible();
	await expect(page.locator('aside.card p.summary')).not.toBeEmpty();
	await expect(page.locator('svg.stage a.record.selected')).toHaveAttribute('data-id', 'rate-limiting');
	await expect(page.locator('svg.stage path.relationship.composes')).toHaveCount(0);
	expect(await page.locator('svg.stage a.record.match').count()).toBeGreaterThan(0);
	await expect(page.locator('svg.stage a.record[data-id="rate-limiting"]')).toHaveAttribute(
		'href',
		/^\/ontology\/rate-limiting\?/,
	);
});

test('the selected record titles the page through history and clearing, and a late answer never names another record', async ({
	page,
}) => {
	const asked: string[] = [];
	await page.route('**/ontology/*/__data.json*', async (route) => {
		const id = new URL(route.request().url()).pathname.split('/').at(-2) ?? '';
		asked.push(id);
		if (id === 'layered-rag') await new Promise((resolve) => setTimeout(resolve, 1500));
		await route.continue();
	});
	await page.goto(`/de${ATLAS}?perspective=strata&id=rate-limiting`);
	const heading = page.locator('aside.card h2');
	await expect(heading).toBeVisible();
	const first = await heading.textContent();
	await expect(page).toHaveTitle(new RegExp(`^${await heading.textContent()} — Ontology Atlas`));
	const summary = page.locator('aside.card p.summary');
	await expect(summary).not.toBeEmpty();
	const rateLimiting = await summary.textContent();

	const select = (id: string) =>
		page.evaluate((next) => {
			(document.querySelector(`svg.stage a.record[data-id="${next}"]`) as HTMLElement | null)?.dispatchEvent(
				new MouseEvent('click', { bubbles: true, cancelable: true }),
			);
		}, id);
	await select('layered-rag');
	await expect.poll(() => asked).toContain('layered-rag');
	for (const id of ['rate-limiting', 'layered-rag', 'rate-limiting']) await select(id);
	await expect(page).toHaveURL(/id=rate-limiting/);
	await page.waitForTimeout(2000);
	await expect(summary).toHaveText(rateLimiting ?? '');
	expect(asked.filter((id) => id === 'layered-rag')).toHaveLength(1);
	expect(asked.filter((id) => id === 'rate-limiting')).toHaveLength(1);

	// A selection overtaken by the next one may never reach the history: let two arrive for certain.
	for (const id of ['layered-rag', 'rate-limiting']) {
		await select(id);
		await expect(page).toHaveURL(new RegExp(`id=${id}`));
	}
	await page.goBack();
	await expect(page).toHaveURL(/id=layered-rag/);
	await expect(heading).not.toHaveText(first ?? '');
	await expect(page).toHaveTitle(new RegExp(`^${await heading.textContent()} — Ontology Atlas`));
	await expect(summary).not.toHaveText(rateLimiting ?? '');

	await page.getByRole('link', { name: 'Clear the selection' }).click();
	await expect(heading).toHaveCount(0);
	await expect(page).toHaveTitle(/^Ontology Atlas — /);
	await page.goBack();
	await expect(heading).toBeVisible();
	await expect(page).toHaveTitle(new RegExp(`^${await heading.textContent()} — Ontology Atlas`));
});

test('the selected record’s card leaves the Wheel’s ring uncovered', async ({ page }) => {
	await page.goto(`${ATLAS}?perspective=wheel&id=layered-rag`);
	const card = await page.locator('aside.card').boundingBox();
	const marks = await page
		.locator('svg.stage a.record .shape')
		.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().right));
	expect(card && Math.max(...marks) < card.x).toBe(true);
});
