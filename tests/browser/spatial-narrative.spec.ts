import { expect, type Page, test } from '@playwright/test';

/**
 * "From Intention to Architecture", the showcase of a scroll-driven spatial narrative
 * (`docs/blueprint/3d/scroll-driven-spatial-transformation.md`, its reference exhibit; the third
 * exhibit of `docs/blueprint/3d/adaptive-spatial-rendering.md`): narrative progress,
 * read from the scroll position, is the state; one pose per frame is drawn as SVG, or as WebGL
 * where a probe allows.
 *
 * The narrative states its progress, chapter and backend on its root (`data-progress`,
 * `data-chapter`, `data-backend`); the canvas counts its frames (`data-frames`).
 */

const PAGE = '/showcases/3d/intention-to-architecture';
const CHAPTERS = ['intention', 'ontology', 'selection', 'composition', 'cost', 'verification', 'realization'];

const narrative = (page: Page) => page.locator('[data-glyph-narrative]');
const stageSvg = (page: Page) => page.locator('[data-narrative-stage] svg');
const progress = (page: Page) => narrative(page).getAttribute('data-progress').then(Number);

function withoutWebgl(page: Page) {
	return page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
			return kind.startsWith('webgl') ? null : (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
		} as typeof original;
	});
}

/** Opens the page and waits until the narrative is hydrated: its controls exist only then. */
async function open(page: Page) {
	await page.goto(PAGE);
	await expect(page.locator('[data-narrative-controls] .toggle-group').first()).toBeVisible();
}

/**
 * Scrolls so the middle of a chapter sits on the reading line (the middle of the window beside the
 * picture; a little above the middle of what is left under a picture pinned on top), and waits
 * for the frame that reads it. Twice, because the pinned picture only settles once scrolled to.
 */
async function readChapter(page: Page, index: number) {
	for (let pass = 0; pass < 2; pass++) {
		await page.evaluate((at) => {
			const chapter = document.querySelectorAll<HTMLElement>('[data-narrative-chapter]')[at];
			const box = chapter.getBoundingClientRect();
			const beside = window.matchMedia('(min-width: 60rem)').matches;
			const top = beside ? 0 : (document.querySelector('[data-narrative-stage]')?.getBoundingClientRect().bottom ?? 0);
			const line = top + (window.innerHeight - top) * (beside ? 0.5 : 0.4);
			window.scrollBy(0, box.top + box.height / 2 - line);
		}, index);
		await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
	}
	await expect(narrative(page)).toHaveAttribute('data-chapter', CHAPTERS[index]);
}

/**
 * The drawn frame of a picture: every path by what it draws. Attribute order is left out, since
 * server-rendered and client-rendered markup order the same attributes differently.
 */
function frameOf(svg: ReturnType<typeof stageSvg>) {
	return svg.evaluate((element) =>
		[...element.querySelectorAll('path')].map((path) =>
			['d', 'data-feature', 'style', 'fill-opacity'].map((name) => path.getAttribute(name)).join('|'),
		),
	);
}

async function scrollTo(page: Page, y: number) {
	await page.evaluate((top) => window.scrollTo(0, top), y);
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

test.describe('spatial narrative on the Adaptive Spatial Rendering blueprint', () => {
	test('without scripts every chapter is there, with its own still picture, and the way on follows', async ({
		browser,
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(PAGE);
		await expect(narrative(page)).toHaveAttribute('data-chapter', 'intention');
		await expect(page.locator('[data-narrative-chapter]')).toHaveCount(CHAPTERS.length);
		for (const still of await page.locator('[data-narrative-still] svg').all()) {
			await expect(still).toBeVisible();
			expect(await still.locator('path').count()).toBeGreaterThan(5);
		}
		// Nothing pinned that cannot move, no control that cannot work.
		await expect(page.locator('[data-narrative-stage]')).toBeHidden();
		await expect(page.locator('[data-narrative-controls]')).toBeHidden();
		await expect(page.locator('#narrative-end')).toBeAttached();
		await expect(page.getByRole('link', { name: 'Skip the exhibit' })).toHaveAttribute('href', '#narrative-end');
		await context.close();
	});

	test('the first frame is in the document before any script runs', async ({ request }) => {
		const html = await (await request.get(PAGE)).text();
		expect(html).toContain('data-glyph-narrative');
		expect(html).toMatch(/data-narrative-stage[^>]*>[\s\S]*?<svg[^>]*role="img"[\s\S]*?<path /);
	});

	test('scrolling moves the picture through every chapter, and back to exactly where it began', async ({ page }) => {
		// The SVG backend, so every frame can be read back; the canvas has its own test below.
		await withoutWebgl(page);
		await open(page);
		const first = await frameOf(stageSvg(page));
		for (let index = 0; index < CHAPTERS.length; index++) await readChapter(page, index);
		const last = await frameOf(stageSvg(page));
		expect(last).not.toEqual(first);
		for (let index = CHAPTERS.length - 1; index >= 0; index--) await readChapter(page, index);
		await scrollTo(page, 0);
		await expect(narrative(page)).toHaveAttribute('data-progress', '0');
		expect(await frameOf(stageSvg(page))).toEqual(first);
	});

	test('a chapter at rest is drawn exactly as its still picture, however it was reached', async ({ page }) => {
		await withoutWebgl(page);
		await open(page);
		// A jump by the chapter list, far ahead, then reading the chapter: the same picture.
		await page.getByRole('navigation', { name: 'Chapters' }).getByRole('link', { name: 'Verification' }).click();
		await readChapter(page, 5);
		const still = page.locator('[data-narrative-still] svg').nth(5);
		expect(await frameOf(stageSvg(page))).toEqual(await frameOf(still));
		await readChapter(page, 2);
		expect(await frameOf(stageSvg(page))).toEqual(await frameOf(page.locator('[data-narrative-still] svg').nth(2)));
	});

	test('between chapters the picture moves with the scroll, and the same place always shows the same frame', async ({
		page,
	}) => {
		await withoutWebgl(page);
		await open(page);
		await readChapter(page, 1);
		const from = await page.evaluate(() => window.scrollY);
		await readChapter(page, 2);
		const to = await page.evaluate(() => window.scrollY);
		const middle = Math.round((from + to) / 2);
		await scrollTo(page, middle);
		const between = await progress(page);
		expect(between).toBeGreaterThan(1);
		expect(between).toBeLessThan(2);
		const frame = await frameOf(stageSvg(page));
		// Away and back by a different road: the frame depends on the place, not on the way there.
		await scrollTo(page, to + 2_000);
		await scrollTo(page, middle);
		expect(await progress(page)).toBe(between);
		expect(await frameOf(stageSvg(page))).toEqual(frame);
	});

	test('reduced motion shows chapters only, never the moves between them', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await withoutWebgl(page);
		await open(page);
		await readChapter(page, 3);
		const from = await page.evaluate(() => window.scrollY);
		await readChapter(page, 4);
		const to = await page.evaluate(() => window.scrollY);
		await scrollTo(page, Math.round(from + (to - from) * 0.4));
		const chapter = await narrative(page).getAttribute('data-chapter');
		const index = CHAPTERS.indexOf(chapter ?? '');
		expect(await frameOf(stageSvg(page))).toEqual(await frameOf(page.locator('[data-narrative-still] svg').nth(index)));
	});

	test('without WebGL the SVG carries the narrative and the 3D engine is never requested', async ({ page }) => {
		await withoutWebgl(page);
		const requested: string[] = [];
		page.on('request', (request) => requested.push(request.url()));
		await open(page);
		for (let index = 0; index < CHAPTERS.length; index++) await readChapter(page, index);
		await expect(narrative(page)).toHaveAttribute('data-backend', 'svg');
		await expect(page.locator('[data-narrative-stage] canvas')).toHaveCount(0);
		expect(requested.filter((url) => /three|GlyphCanvas/.test(url))).toEqual([]);
		// Asking for 3D on a device without it says so and keeps drawing the SVG.
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: '3D' }).click();
		await expect(page.getByRole('status')).toContainText('3D is not available');
		await expect(narrative(page)).toHaveAttribute('data-backend', 'svg');
	});

	test('the canvas draws only while the progress changes, and a lost context hands the same moment to SVG', async ({
		page,
	}) => {
		await open(page);
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: '3D' }).click();
		await readChapter(page, 1);
		await expect(narrative(page)).toHaveAttribute('data-backend', 'webgl');
		const canvas = page.locator('[data-narrative-stage] canvas');
		const frames = () => canvas.getAttribute('data-frames').then(Number);
		await page.waitForTimeout(500);
		const resting = await frames();
		await page.waitForTimeout(1_500);
		expect(await frames()).toBe(resting);
		await readChapter(page, 2);
		const moved = await frames();
		expect(moved).toBeGreaterThan(resting);
		await page.waitForTimeout(1_000);
		expect(await frames()).toBe(moved);

		const at = await progress(page);
		await canvas.evaluate((element: HTMLCanvasElement) =>
			element.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
		);
		await expect(narrative(page)).toHaveAttribute('data-backend', 'svg');
		await expect(page.getByRole('status')).toContainText('The 3D view was lost');
		expect(await progress(page)).toBe(at);
		expect(await stageSvg(page).locator('path').count()).toBeGreaterThan(10);
		await readChapter(page, 3);
		await expect(narrative(page)).toHaveAttribute('data-chapter', 'composition');
	});

	test('with still pictures nothing listens or draws, and the 3D context is released', async ({ page }) => {
		// The narrative is the whole page, so it is never out of view while the page is open; the
		// still pictures are the way to stop it, and leaving the page unmounts it.
		await open(page);
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: '3D' }).click();
		await readChapter(page, 2);
		await expect(page.locator('[data-narrative-stage] canvas')).toHaveCount(1);
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: 'Still pictures' }).click();
		await expect(page.locator('[data-narrative-stage] canvas')).toHaveCount(0);
		const resting = await progress(page);
		await page.mouse.wheel(0, 400);
		await page.waitForTimeout(300);
		expect(await progress(page)).toBe(resting);
		// Coming back draws the current moment again.
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: 'Moving picture' }).click();
		await readChapter(page, 4);
		await expect(page.locator('[data-narrative-stage] canvas')).toHaveCount(1);
	});

	test('still pictures replace the moving one, and the reader can come back to it', async ({ page }) => {
		await open(page);
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: 'Still pictures' }).click();
		await expect(page.locator('[data-narrative-stage]')).toBeHidden();
		await expect(page.locator('[data-narrative-still]').first()).toBeVisible();
		await page.locator('[data-narrative-controls]').getByRole('radio', { name: 'Moving picture' }).click();
		await expect(page.locator('[data-narrative-stage]')).toBeVisible();
		await readChapter(page, 3);
	});

	test('on a phone the picture is pinned above the text and follows it', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await withoutWebgl(page);
		await open(page);
		await readChapter(page, 2);
		const stage = await page.locator('[data-narrative-stage]').boundingBox();
		expect(stage?.y).toBeLessThan(5);
		await readChapter(page, 5);
		expect((await page.locator('[data-narrative-stage]').boundingBox())?.y).toBeLessThan(5);
	});

	test('the 3D hub offers it as a showcase card, and its documentation is a button of its own', async ({ page }) => {
		await page.goto('/showcases/3d');
		const card = page.getByRole('link', { name: /From Intention to Architecture/ });
		await expect(card).toHaveAttribute('href', PAGE);
		// The hub's cards lead to showcases only; documentation is behind the header's Docs control.
		await expect(page.locator('main a[href^="/docs/"]:not(.header-actions a)')).toHaveCount(0);
		await page.goto(PAGE);
		await expect(page.locator('.header-actions a[href^="/docs/blueprint/"]')).toHaveAttribute(
			'href',
			'/docs/blueprint/3d/scroll-driven-spatial-transformation',
		);
	});

	for (const blueprint of ['scroll-driven-spatial-transformation', 'adaptive-spatial-rendering']) {
		test(`the ${blueprint} blueprint documents the narrative and loads none of it`, async ({ page }) => {
			const requested: string[] = [];
			page.on('request', (request) => requested.push(request.url()));
			await page.goto(`/docs/blueprint/3d/${blueprint}`);
			await page.waitForLoadState('load');
			await page.waitForTimeout(1_000);
			await expect(page.locator('[data-glyph-narrative]')).toHaveCount(0);
			expect(requested.filter((url) => /narrative/i.test(url))).toEqual([]);
		});
	}
});
