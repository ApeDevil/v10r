import { type CDPSession, expect, type Page, test } from '@playwright/test';
import { HEAT_PUMP_CLASSES } from '../../src/lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

/**
 * `/showcases/3d/product-browser` end to end: the address is the navigation state, the glyphs
 * are in the HTML as SVG, and 3D is an enhancement on the same picture. The page states what it
 * is doing on its stage element (`data-class`, `data-backend`, `data-moving`) and the canvas
 * counts its frames (`data-frames`), so nothing here reaches into the page's code.
 *
 * Headless Chromium draws WebGL in software (SwiftShader). "Auto" therefore stays on SVG here,
 * exactly as it does on a device without a GPU; the 3D specs choose "3D" explicitly.
 */

const BASE = '/showcases/3d/product-browser';
const RENDER_KEY = 'product-browser-render';
const childrenOf = (id: string) =>
	HEAT_PUMP_CLASSES.filter((productClass) => productClass.id.slice(0, productClass.id.lastIndexOf('/')) === id);
const labelOf = (id: string) => HEAT_PUMP_CLASSES.find((productClass) => productClass.id === id)?.label ?? '';

const stage = (page: Page) => page.getByTestId('product-stage');
const classLink = (page: Page, id: string) => stage(page).locator(`a[data-class="${id}"]:visible`);
const trailLink = (page: Page, id: string) => stage(page).locator(`a[data-trail="${id}"]:visible`);
const settled = (page: Page, id: string) =>
	expect(stage(page))
		.toHaveAttribute('data-class', id)
		.then(() => expect(stage(page)).toHaveAttribute('data-moving', 'false'));

/** Hydrated: the page knows its width, has swapped the per-glyph pictures for one stage and listens for clicks. */
const hydrated = (page: Page, timeout?: number) =>
	expect(stage(page).locator('.frame:not(.either)')).toHaveCount(1, timeout ? { timeout } : undefined);

/** What the stage's SVG draws, path by path: the same whichever order a browser wrote the attributes in. */
const picture = (page: Page) =>
	stage(page)
		.locator('svg path')
		.evaluateAll((paths) =>
			paths.map((path) =>
				['d', 'data-feature', 'fill-opacity', 'style'].map((name) => path.getAttribute(name) ?? '').join(' | '),
			),
		);

const errorsOf = new WeakMap<Page, string[]>();

/** The share of pixels in which two screenshots of the same size differ by more than antialiasing. */
const differing = (page: Page, first: Buffer, second: Buffer) =>
	page.evaluate(
		async ([a, b]) => {
			const pixels = async (source: string) => {
				const image = new Image();
				image.src = `data:image/png;base64,${source}`;
				await image.decode();
				const canvas = document.createElement('canvas');
				canvas.width = image.width;
				canvas.height = image.height;
				const context = canvas.getContext('2d');
				if (!context) throw new Error('no 2D canvas');
				context.drawImage(image, 0, 0);
				return context.getImageData(0, 0, image.width, image.height).data;
			};
			const [one, other] = [await pixels(a), await pixels(b)];
			let count = 0;
			for (let at = 0; at < one.length; at += 4) {
				const distance =
					Math.abs(one[at] - other[at]) + Math.abs(one[at + 1] - other[at + 1]) + Math.abs(one[at + 2] - other[at + 2]);
				if (distance > 96) count++;
			}
			return count / (one.length / 4);
		},
		[first.toString('base64'), second.toString('base64')],
	);

async function open(page: Page, id = '', render?: 'svg' | '3d') {
	if (render) await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [RENDER_KEY, render]);
	await page.goto(id ? `${BASE}/${id}` : BASE);
	await page
		.getByRole('button', { name: /reject all/i })
		.click({ timeout: 5_000 })
		.catch(() => {});
	await hydrated(page);
	if (render === '3d') await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
}

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	errorsOf.set(page, errors);
	page.on('console', (message) => {
		if (message.type() !== 'error') return;
		// A production-mode server rate-limits the site's own side requests (never this page's)
		// once one address has loaded dozens of pages in a minute, which only a test run does.
		if (message.text().includes('429') && !message.location().url.includes(BASE)) return;
		errors.push(`${message.text()} ${message.location().url}`);
	});
	page.on('pageerror', (error) => errors.push(String(error)));
});

test.afterEach(async ({ page }) => {
	expect(errorsOf.get(page)).toEqual([]);
});

test.describe('addresses', () => {
	test('every class has an address that shows it, its trail and its kinds', async ({ page }) => {
		await open(page, '', 'svg');
		for (const productClass of HEAT_PUMP_CLASSES) {
			await page.goto(`${BASE}/${productClass.id}`);
			await expect(stage(page)).toHaveAttribute('data-class', productClass.id);
			await expect(page).toHaveTitle(new RegExp(productClass.label.replace(/[&]/g, '.')));
			const kinds = childrenOf(productClass.id);
			await expect(stage(page).locator('a[data-class]:visible')).toHaveCount(kinds.length);
			for (const kind of kinds) await expect(classLink(page, kind.id)).toHaveText(kind.label);
			const ancestors = productClass.id.split('/').length - (kinds.length > 0 ? 0 : 1);
			await expect(stage(page).locator('a[data-trail]:visible')).toHaveCount(ancestors);
			if (kinds.length === 0)
				await expect(stage(page).locator('[data-current]:visible')).toHaveText(productClass.label);
			expect(await stage(page).locator('svg:visible path').count()).toBeGreaterThan(10);
		}
	});

	test('an address that names no class is not found', async ({ page }) => {
		const response = await page.goto(`${BASE}/heat-pump/steam`);
		expect(response?.status()).toBe(404);
		errorsOf.set(page, []);
	});

	test('a deep link and a reload land on the same picture as navigating there', async ({ page }) => {
		const deep = 'heat-pump/air-to-water/split';
		await open(page, '', 'svg');
		for (const id of ['heat-pump', 'heat-pump/air-to-water', deep]) {
			await classLink(page, id).click();
			await settled(page, id);
		}
		const navigated = await picture(page);
		await page.reload();
		await hydrated(page);
		expect(await picture(page)).toEqual(navigated);
		await expect(trailLink(page, deep)).toHaveAttribute('aria-current', 'true');
	});
});

test.describe('unfolding', () => {
	test('forward unfolds a class into its kinds, backward collapses them into it', async ({ page }) => {
		await open(page, '', 'svg');
		await expect(stage(page).locator('a[data-class]')).toHaveCount(1);
		await expect(stage(page).locator('a[data-trail]')).toHaveCount(0);

		await classLink(page, 'heat-pump').click();
		await expect(stage(page)).toHaveAttribute('data-moving', 'true');
		await settled(page, 'heat-pump');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump$`));
		await expect(page.getByTestId('announcement')).toHaveText(`Heat Pump: ${childrenOf('heat-pump').length} kinds`);

		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
		await expect(trailLink(page, 'heat-pump')).toBeVisible();

		// The class unfolded right now collapses; an earlier ancestor opens that ancestor.
		await expect(trailLink(page, 'heat-pump/air-to-water')).toHaveAccessibleName('Collapse Air-to-Water');
		await trailLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump');
		await trailLink(page, 'heat-pump').click();
		await settled(page, '');
		await expect(page).toHaveURL(new RegExp(`${BASE}$`));
	});

	test('the browser back and forward buttons replay the same steps', async ({ page }) => {
		await open(page, '', 'svg');
		await classLink(page, 'heat-pump').click();
		await settled(page, 'heat-pump');
		await classLink(page, 'heat-pump/brine-to-water').click();
		await settled(page, 'heat-pump/brine-to-water');
		await page.goBack();
		await settled(page, 'heat-pump');
		await page.goBack();
		await settled(page, '');
		await page.goForward();
		await settled(page, 'heat-pump');
		await page.goForward();
		await settled(page, 'heat-pump/brine-to-water');
		await expect(stage(page).locator('[data-current]')).toHaveText(labelOf('heat-pump/brine-to-water'));
	});

	test('reversing during a transition runs it back from where it was', async ({ page }) => {
		await open(page, 'heat-pump', 'svg');
		await classLink(page, 'heat-pump/air-to-water').click();
		await expect(stage(page)).toHaveAttribute('data-moving', 'true');
		await page.goBack();
		await settled(page, 'heat-pump');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump$`));
		await expect(stage(page).locator('a[data-class]')).toHaveCount(childrenOf('heat-pump').length);
	});

	test('rapid navigation ends on the last address asked for, with its picture', async ({ page }) => {
		await open(page, 'heat-pump', 'svg');
		// Five navigations, each sent as soon as the address has changed and long before the
		// stage has settled: unfold, collapse, unfold another, back, unfold the first again.
		const at = (id: string) => expect(page).toHaveURL(new RegExp(`${BASE}/${id}$`));
		await classLink(page, 'heat-pump/air-to-water').click();
		await at('heat-pump/air-to-water');
		await trailLink(page, 'heat-pump/air-to-water').click({ force: true });
		await at('heat-pump');
		await classLink(page, 'heat-pump/water-to-water').click({ force: true });
		await at('heat-pump/water-to-water');
		await page.goBack({ waitUntil: 'commit' });
		await at('heat-pump');
		await expect(stage(page)).toHaveAttribute('data-moving', 'true');
		await classLink(page, 'heat-pump/air-to-water').click({ force: true });
		await settled(page, 'heat-pump/air-to-water');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump/air-to-water$`));
		const arrived = await picture(page);
		await page.reload();
		await hydrated(page);
		expect(await picture(page)).toEqual(arrived);
	});

	test('reduced motion changes the picture at once', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, '', 'svg');
		const moved: string[] = [];
		await page.exposeFunction('stageMoved', (value: string) => moved.push(value));
		await stage(page).evaluate((element) => {
			new MutationObserver(() =>
				(window as unknown as { stageMoved: (value: string) => void }).stageMoved(element.dataset.moving ?? ''),
			).observe(element, { attributes: true, attributeFilter: ['data-moving'] });
		});
		await classLink(page, 'heat-pump').click();
		await settled(page, 'heat-pump');
		await expect(classLink(page, 'heat-pump/air-to-water')).toBeVisible();
		expect(moved).toEqual([]);
	});
});

test.describe('keyboard and focus', () => {
	test('the whole hierarchy is reachable and reversible from the keyboard', async ({ page }) => {
		await open(page, '', 'svg');
		await classLink(page, 'heat-pump').focus();
		await page.keyboard.press('Enter');
		await settled(page, 'heat-pump');
		// Focus arrives on the first kind, so the next key continues the walk.
		await expect(classLink(page, 'heat-pump/air-to-water')).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(classLink(page, 'heat-pump/brine-to-water')).toBeFocused();
		await page.keyboard.press('End');
		await expect(classLink(page, 'heat-pump/flexible-heat-source')).toBeFocused();
		await page.keyboard.press('Home');
		await page.keyboard.press('ArrowLeft');
		await expect(classLink(page, 'heat-pump/flexible-heat-source')).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('Enter');
		await settled(page, 'heat-pump/brine-to-water');
		await expect(stage(page).locator('[data-current]')).toBeFocused();

		// Escape goes one step up and focus returns to the class just left.
		await page.keyboard.press('Escape');
		await settled(page, 'heat-pump');
		await expect(classLink(page, 'heat-pump/brine-to-water')).toBeFocused();
		await page.keyboard.press('Escape');
		await settled(page, '');
		await expect(classLink(page, 'heat-pump')).toBeFocused();
	});

	test('every control is a link with a name, in reading order', async ({ page }) => {
		await open(page, 'heat-pump/air-to-water', 'svg');
		await expect(page.getByRole('navigation', { name: 'Where you are' }).getByRole('link')).toHaveCount(2);
		const kinds = page.getByRole('list', { name: 'Product classes' }).getByRole('link');
		await expect(kinds).toHaveText(childrenOf('heat-pump/air-to-water').map((kind) => kind.label));
	});
});

test.describe('render backends', () => {
	test('SVG is in the document before any script runs, and works without scripts', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(`${BASE}/heat-pump`);
		expect(await stage(page).locator('svg:visible path').count()).toBeGreaterThan(50);
		// Each glyph is in the HTML once, on its own; CSS places it for the width at hand.
		await expect(stage(page).locator('.frame:visible')).toHaveCount(1);
		await expect(stage(page).locator('svg')).toHaveCount(1 + childrenOf('heat-pump').length);
		const placed = () =>
			stage(page)
				.locator('.glyph')
				.evaluateAll((glyphs) => glyphs.map((glyph) => Math.round(glyph.getBoundingClientRect().left)));
		const wide = await placed();
		await page.setViewportSize({ width: 390, height: 800 });
		expect(await placed()).not.toEqual(wide);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		await page.setViewportSize({ width: 1280, height: 720 });
		await classLink(page, 'heat-pump/air-to-water').click();
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump/air-to-water$`));
		await expect(stage(page).locator('a[data-class]:visible')).toHaveCount(childrenOf('heat-pump/air-to-water').length);
		await context.close();
	});

	test('the SVG preference never loads the 3D engine', async ({ page }) => {
		await open(page, 'heat-pump', 'svg');
		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		await expect(stage(page).locator('canvas')).toHaveCount(0);
		// three.js announces itself on `window` when its module is evaluated.
		expect(await page.evaluate(() => '__THREE__' in window)).toBe(false);
	});

	test('the rendering preference switches backend in place and is remembered', async ({ page }) => {
		await open(page, 'heat-pump');
		await expect(page.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: '3D', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		await expect(stage(page).locator('svg')).toHaveCount(0);
		await page.getByRole('button', { name: 'SVG', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		await expect(stage(page).locator('canvas')).toHaveCount(0);
		await page.reload();
		await expect(page.getByRole('button', { name: 'SVG', exact: true })).toHaveAttribute('aria-pressed', 'true');
		await expect(stage(page)).toHaveAttribute('data-class', 'heat-pump');
	});

	test('without WebGL the page stays on SVG and says so when 3D is asked for', async ({ page }) => {
		await page.addInitScript(() => {
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
				return kind.startsWith('webgl')
					? null
					: (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
			} as typeof original;
		});
		await page.addInitScript(([key]) => localStorage.setItem(key, '3d'), [RENDER_KEY]);
		await page.goto(`${BASE}/heat-pump`);
		await hydrated(page);
		await expect(page.getByTestId('render-unavailable')).toBeVisible();
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
	});

	// Four kinds on ground and water, then four arrangements behind see-through walls.
	for (const id of ['heat-pump', 'heat-pump/air-to-water'])
		test(`SVG and WebGL draw the same picture, see-through context included: ${id}`, async ({ page }) => {
			await page.setViewportSize({ width: 1100, height: 800 });
			await open(page, id, '3d');
			const webgl = await stage(page).locator('.picture').screenshot();
			await page.getByRole('button', { name: 'SVG', exact: true }).click();
			await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
			const svg = await stage(page).locator('.picture').screenshot();
			// Edges are antialiased differently; a face in a different place, tone or opacity would be far more.
			expect(await differing(page, webgl, svg)).toBeLessThan(0.01);
		});

	test('context is see-through and technology is solid, in the document and on the GPU', async ({ page }) => {
		await open(page, 'heat-pump/air-to-water/split', 'svg');
		const opacities = await stage(page)
			.locator('svg path')
			.evaluateAll((paths) =>
				paths.map((path) => [path.getAttribute('data-feature') ?? '', path.getAttribute('fill-opacity')] as const),
			);
		const context = opacities.filter(([feature]) => /(^|\/)(ground|wall|floor)$/.test(feature));
		expect(context.length).toBeGreaterThan(0);
		for (const [, opacity] of context) expect(Number(opacity)).toBeLessThan(0.5);
		for (const [feature, opacity] of opacities.filter((entry) => !context.includes(entry)))
			expect(opacity, feature).toBeNull();
		// One draw call for the solid triangles, one for the see-through ones after them.
		await page.getByRole('button', { name: '3D', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		await expect(stage(page).locator('canvas')).toHaveAttribute('data-draw-calls', '2');
		// Nothing see-through on the entry stage: the second call is not made.
		await trailLink(page, 'heat-pump').click();
		await settled(page, 'heat-pump');
		await trailLink(page, 'heat-pump').click();
		await settled(page, '');
		await expect(stage(page).locator('canvas')).toHaveAttribute('data-draw-calls', '1');
	});

	test('a lost WebGL context falls back to SVG on the same class and comes back', async ({ page }) => {
		await open(page, 'heat-pump/air-to-water', '3d');
		const lose = (restore: boolean) =>
			stage(page)
				.locator('canvas')
				.evaluate((canvas: HTMLCanvasElement, back) => {
					// A lost context hands out no extensions: keep the one asked for while it was alive.
					const kept = window as unknown as { loseContext?: WEBGL_lose_context | null };
					kept.loseContext ??= canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
					if (back) kept.loseContext?.restoreContext();
					else kept.loseContext?.loseContext();
				}, restore);
		await lose(false);
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		await expect(stage(page)).toHaveAttribute('data-class', 'heat-pump/air-to-water');
		expect(await stage(page).locator('svg path').count()).toBeGreaterThan(50);
		// Navigation goes on while the context is gone.
		await classLink(page, 'heat-pump/air-to-water/split').click();
		await settled(page, 'heat-pump/air-to-water/split');
		await lose(true);
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump/air-to-water/split$`));
	});

	test('nothing is rendered while nothing changes', async ({ page }) => {
		await open(page, 'heat-pump', '3d');
		const frames = () => stage(page).locator('canvas').getAttribute('data-frames').then(Number);
		await page.waitForTimeout(500);
		const resting = await frames();
		await page.waitForTimeout(2_000);
		expect(await frames()).toBe(resting);
		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
		const after = await frames();
		expect(after).toBeGreaterThan(resting);
		await page.waitForTimeout(1_000);
		expect(await frames()).toBe(after);
	});

	test('100 navigation cycles leave memory and GPU buffers where they were', async ({ page }) => {
		test.setTimeout(900_000);
		await open(page, 'heat-pump', '3d');
		const session: CDPSession = await page.context().newCDPSession(page);
		const heap = async () => {
			await session.send('HeapProfiler.collectGarbage');
			return (await session.send('Runtime.getHeapUsage')).usedSize;
		};
		const cycle = async () => {
			await classLink(page, 'heat-pump/air-to-water').click();
			await settled(page, 'heat-pump/air-to-water');
			await page.keyboard.press('Escape');
			await settled(page, 'heat-pump');
		};
		// Warm up: lazy chunks, caches and the largest vertex buffer are in place after a few cycles.
		for (let warm = 0; warm < 5; warm++) await cycle();
		const before = await heap();
		for (let count = 0; count < 100; count++) await cycle();
		const after = await heap();
		const canvas = stage(page).locator('canvas');
		// One geometry, whatever was navigated: buffers are reused or disposed, never left behind.
		await expect(canvas).toHaveAttribute('data-buffers', '1');
		test.info().annotations.push({
			type: 'measured',
			description: `JS heap after GC: ${(before / 1e6).toFixed(1)} MB before, ${(after / 1e6).toFixed(1)} MB after 100 cycles`,
		});
		expect(after - before).toBeLessThan(5_000_000);
	});
});

test.describe('small screens and slow devices', () => {
	test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

	test('a narrow screen wraps rows, scrolls only down and keeps touch targets large', async ({ page }) => {
		await open(page, 'heat-pump', 'svg');
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		const boxes = await stage(page)
			.locator('a[data-class]')
			.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
		expect(boxes).toHaveLength(childrenOf('heat-pump').length);
		expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBeGreaterThan(1);
		for (const box of boxes) {
			expect(box.width).toBeGreaterThanOrEqual(44);
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.left).toBeGreaterThanOrEqual(0);
			expect(box.right).toBeLessThanOrEqual(360);
		}
		await classLink(page, 'heat-pump/air-to-water').tap();
		await settled(page, 'heat-pump/air-to-water');
		// Arrangements stand two to a row, each still a phone-sized picture with a full touch target.
		const arrangements = await stage(page)
			.locator('a[data-class]')
			.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
		expect(new Set(arrangements.map((box) => Math.round(box.top))).size).toBe(2);
		for (const box of arrangements) {
			expect(box.width).toBeGreaterThanOrEqual(150);
			expect(box.right).toBeLessThanOrEqual(360);
		}
		await trailLink(page, 'heat-pump/air-to-water').tap();
		await settled(page, 'heat-pump');
	});

	test('on a slow connection and a slow processor the glyphs are there before the scripts', async ({ page }) => {
		// Minutes on a dev server, which sends hundreds of unbundled modules; seconds on a build.
		test.setTimeout(900_000);
		const session = await page.context().newCDPSession(page);
		await session.send('Network.enable');
		// Simulated: 1.6 Mbit/s with 150 ms latency and a 4x slower CPU. A dev server sends unbundled
		// modules, so the times this notes are only meaningful against a production build.
		await session.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: 150,
			downloadThroughput: (1600 * 1024) / 8,
			uploadThroughput: (750 * 1024) / 8,
		});
		await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		await page.addInitScript(([key]) => localStorage.setItem(key, 'svg'), [RENDER_KEY]);
		const started = Date.now();
		await page.goto(`${BASE}/heat-pump`, { waitUntil: 'commit' });
		await expect(stage(page).locator('svg:visible path').first()).toBeAttached({ timeout: 60_000 });
		const glyphs = Date.now() - started;
		// The links work from the HTML alone, before the page's scripts have arrived.
		await expect(classLink(page, 'heat-pump/air-to-water')).toHaveAttribute('href', /heat-pump\/air-to-water$/);
		await hydrated(page, 780_000);
		test.info().annotations.push({
			type: 'simulated',
			description: `1.6 Mbit/s, 150 ms latency, 4x CPU: glyphs after ${glyphs} ms, interactive after ${Date.now() - started} ms`,
		});
		await classLink(page, 'heat-pump/air-to-water').tap();
		await expect(stage(page)).toHaveAttribute('data-class', 'heat-pump/air-to-water', { timeout: 60_000 });
		await expect(stage(page)).toHaveAttribute('data-moving', 'false', { timeout: 60_000 });
	});
});

test.describe('glyph laboratory', () => {
	const LAB = `${BASE}/glyphs`;
	const openLab = async (page: Page, query: string) => {
		await page.goto(`${LAB}${query}`);
		await page
			.getByRole('button', { name: /reject all/i })
			.click({ timeout: 5_000 })
			.catch(() => {});
		await expect(page.getByTestId('webgl-status')).toHaveAttribute('data-status', 'drawing');
	};

	// The settled stage, the middle of an unfold, and the dark stage: transparency must agree in each.
	for (const query of [
		'?class=heat-pump&at=100',
		'?class=heat-pump/air-to-water&at=55',
		'?class=heat-pump/air-to-water&at=100&stage=dark',
	])
		test(`both backends agree on a see-through frame: ${query}`, async ({ page }) => {
			await page.setViewportSize({ width: 1280, height: 900 });
			await openLab(page, query);
			const svg = await page.getByTestId('stage-svg').screenshot();
			const webgl = await page.getByTestId('stage-webgl').screenshot();
			expect(await differing(page, svg, webgl)).toBeLessThan(0.012);
		});

	test('a link reproduces a look, and the defaults come back on request', async ({ page }) => {
		await openLab(page, '?variant=b&wall=60&transparency=hybrid');
		const sliders = page.getByTestId('look-sliders');
		await expect(sliders).toContainText('60 %');
		await expect(page.getByTestId('look-link')).toHaveAttribute('href', '?variant=b&transparency=hybrid&wall=60');
		// Phase 2 geometry: its housing is a plain box, with no base under it.
		const features = () =>
			page
				.getByTestId('specimen')
				.first()
				.locator('svg path')
				.evaluateAll((paths) => [...new Set(paths.map((path) => path.getAttribute('data-feature')))]);
		expect(await features()).not.toContain('base');
		await page.getByRole('button', { name: 'Restore defaults' }).click();
		await expect(page.getByTestId('look-link')).toHaveAttribute('href', '?variant=d');
		expect(await features()).toContain('base');
	});

	test('the four directions are drawn from the two families, and only two of them recede', async ({ page }) => {
		await openLab(page, '?class=heat-pump');
		const seeThrough = (direction: string) =>
			page.locator(`[data-direction="${direction}"] svg path[fill-opacity]`).count();
		expect(await seeThrough('a')).toBe(0);
		expect(await seeThrough('c')).toBe(0);
		expect(await seeThrough('b')).toBeGreaterThan(0);
		expect(await seeThrough('d')).toBeGreaterThan(0);
	});
});
