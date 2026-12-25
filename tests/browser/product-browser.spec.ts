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
const MOTION_KEY = 'product-browser-motion';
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
				[
					path.closest('g')?.getAttribute('transform') ?? '',
					...['d', 'data-feature', 'fill-opacity', 'fill'].map((name) => path.getAttribute(name) ?? ''),
				].join(' | '),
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

/** How much greener than red or blue the greenest pixel is within a few pixels of a point of the viewport. */
async function greenNear(page: Page, x: number, y: number): Promise<number> {
	const shot = await page.screenshot({ clip: { x: Math.round(x) - 4, y: Math.round(y) - 4, width: 9, height: 9 } });
	return page.evaluate(async (source) => {
		const image = new Image();
		image.src = `data:image/png;base64,${source}`;
		await image.decode();
		const canvas = document.createElement('canvas');
		canvas.width = image.width;
		canvas.height = image.height;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('no 2D canvas');
		context.drawImage(image, 0, 0);
		const { data } = context.getImageData(0, 0, image.width, image.height);
		let greenest = -255;
		for (let at = 0; at < data.length; at += 4)
			greenest = Math.max(greenest, data[at + 1] - Math.max(data[at], data[at + 2]));
		return greenest;
	}, shot.toString('base64'));
}

/**
 * Opens an address. Motion is off unless a spec asks for it: every spec that compares pictures
 * or counts frames is about the stage at rest, and the motion specs say `'on'`, or `'unchosen'`
 * for a reader who has never touched the switch.
 */
async function open(page: Page, id = '', render?: 'svg' | '3d', motion: 'on' | 'off' | 'unchosen' = 'off') {
	if (motion !== 'unchosen')
		await page.addInitScript(
			([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value),
			[MOTION_KEY, motion],
		);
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

	test('unfolding and collapsing again and again comes back to the very same picture', async ({ page }) => {
		await open(page, 'heat-pump', 'svg');
		const first = await picture(page);
		for (let cycle = 0; cycle < 4; cycle++) {
			await classLink(page, 'heat-pump/air-to-water').click();
			await settled(page, 'heat-pump/air-to-water');
			await trailLink(page, 'heat-pump/air-to-water').click();
			await settled(page, 'heat-pump');
		}
		expect(await picture(page)).toEqual(first);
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
		// Each class is two links: the class itself, then its explanation.
		const names = (links: ReturnType<Page['getByRole']>) =>
			links.evaluateAll((all) => all.map((link) => link.getAttribute('aria-label') ?? link.textContent?.trim()));
		expect(await names(page.getByRole('navigation', { name: 'Where you are' }).getByRole('link'))).toEqual([
			'Heat Pump',
			'Explain Heat Pump',
			'Collapse Air-to-Water',
			'Explain Air-to-Water',
		]);
		const kinds = page.getByRole('list', { name: 'Product classes' }).getByRole('link');
		expect(await names(kinds)).toEqual(
			childrenOf('heat-pump/air-to-water').flatMap((kind) => [kind.label, `Explain ${kind.label}`]),
		);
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

	test('a line that crosses the wall is one line, seen through the wall in both backends', async ({ page }) => {
		await page.setViewportSize({ width: 1100, height: 800 });
		// A split system shown alone: refrigerant lines from the unit outdoors to the unit indoors.
		await open(page, 'heat-pump/air-to-water/split/indoor-unit-and-outdoor-unit', 'svg');
		const features = await stage(page)
			.locator('svg path')
			.evaluateAll((paths) => paths.map((path) => path.getAttribute('data-feature') ?? ''));
		// The stretch inside the wall is there, solid, and painted before the wall that holds it.
		expect(features).toContain('wall-crossing');
		expect(features.indexOf('wall-crossing')).toBeLessThan(features.indexOf('wall'));
		await expect(stage(page).locator('svg path[data-feature="wall-crossing"][fill-opacity]')).toHaveCount(0);
		// The last crossing path is the shown system's (the small ancestors' come first), its largest face.
		// The class name and publication links above the stage push it down: bring the line into view.
		const line = stage(page).locator('svg path[data-feature="wall-crossing"]').last();
		await line.evaluate((path) => path.scrollIntoView({ block: 'center' }));
		const crossing = await line.boundingBox();
		if (!crossing) throw new Error('the crossing is not drawn');
		const at: [number, number] = [crossing.x + crossing.width / 2, crossing.y + crossing.height / 2];
		// Refrigerant green shows where the line is inside the wall, and not in the wall above it.
		const top = (await stage(page).boundingBox())?.y ?? 0;
		const above = await greenNear(page, at[0], at[1] - crossing.height * 2.5);
		expect(await greenNear(page, ...at)).toBeGreaterThan(above + 25);
		await page.getByRole('button', { name: '3D', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		// Reaching the button scrolled the page: scroll the stage back to where it was measured.
		const moved = (await stage(page).boundingBox())?.y ?? 0;
		await page.evaluate((by) => window.scrollBy(0, by), moved - top);
		await expect.poll(() => greenNear(page, ...at)).toBeGreaterThan(above + 25);
	});

	test('a glyph is drawn with the detail its size gets, the same with and without scripts', async ({ browser }) => {
		const viewport = { width: 1100, height: 800 };
		const plain = await browser.newContext({ javaScriptEnabled: false, viewport });
		const still = await plain.newPage();
		await still.goto(`${BASE}/heat-pump/air-to-water`);
		const glyphs = await stage(still)
			.locator('.glyph')
			.evaluateAll((elements) =>
				elements.map((element) => ({
					side: element.getBoundingClientRect().width,
					marked: element.querySelectorAll('path[data-detail]').length,
					shown: [...element.querySelectorAll('path[data-detail]')].filter(
						(path) => getComputedStyle(path).display !== 'none',
					).length,
				})),
			);
		// The two ancestors are small and lose their detail; the four arrangements keep theirs.
		const small = glyphs.filter((glyph) => glyph.side < 72);
		const large = glyphs.filter((glyph) => glyph.side >= 72);
		expect(small).toHaveLength(2);
		expect(large).toHaveLength(childrenOf('heat-pump/air-to-water').length);
		for (const glyph of small) expect(glyph).toMatchObject({ shown: 0 });
		for (const glyph of small) expect(glyph.marked).toBeGreaterThan(0);
		for (const glyph of large) expect(glyph.shown).toBe(glyph.marked);
		await plain.close();

		const scripted = await browser.newContext({ viewport });
		const page = await scripted.newPage();
		await open(page, 'heat-pump/air-to-water', 'svg');
		const drawn = glyphs.reduce((sum, glyph) => sum + glyph.shown, 0);
		await expect(stage(page).locator('svg path[data-detail]')).toHaveCount(drawn);
		// The 3D backend is handed the same resolved pose: the two pictures agree, detail included.
		const svg = await stage(page).locator('.picture').screenshot();
		await page.getByRole('button', { name: '3D', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		expect(await differing(page, svg, await stage(page).locator('.picture').screenshot())).toBeLessThan(0.01);
		await scripted.close();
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

test.describe('dark theme', () => {
	test.use({ colorScheme: 'dark' });

	test('context takes its night tones, and both backends still draw one picture', async ({ page }) => {
		await page.setViewportSize({ width: 1100, height: 800 });
		await open(page, 'heat-pump', '3d');
		const tokens = await page.evaluate(() => {
			const style = getComputedStyle(document.documentElement);
			const read = (name: string) => style.getPropertyValue(name).trim();
			return {
				dark: document.documentElement.classList.contains('dark'),
				ground: read('--glyph-ground'),
				night: read('--glyph-ground-night'),
				day: read('--glyph-ground-day'),
			};
		});
		expect(tokens.dark).toBe(true);
		expect(tokens.ground).toBe(tokens.night);
		expect(tokens.night).not.toBe(tokens.day);
		const webgl = await stage(page).locator('.picture').screenshot();
		await page.getByRole('button', { name: 'SVG', exact: true }).click();
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		expect(await differing(page, webgl, await stage(page).locator('.picture').screenshot())).toBeLessThan(0.01);
	});
});

test.describe('responsive layout', () => {
	const rows = (page: Page) =>
		stage(page)
			.locator('a[data-class]')
			.evaluateAll((links) => new Set(links.map((link) => Math.round(link.getBoundingClientRect().top))).size);
	const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

	test('the stage follows the width through every layout and comes back to the same picture', async ({ page }) => {
		await page.setViewportSize({ width: 1100, height: 800 });
		await open(page, 'heat-pump/air-to-water', 'svg');
		const wide = await picture(page);
		expect(await rows(page)).toBe(2);
		await page.setViewportSize({ width: 390, height: 800 });
		await expect.poll(() => rows(page)).toBe(2);
		expect(await picture(page)).not.toEqual(wide);
		expect(await fits(page)).toBe(true);
		// Slimmer than any current phone: each arrangement takes the row.
		await page.setViewportSize({ width: 280, height: 800 });
		await expect.poll(() => rows(page)).toBe(childrenOf('heat-pump/air-to-water').length);
		expect(await fits(page)).toBe(true);
		await page.setViewportSize({ width: 1100, height: 800 });
		await expect.poll(() => picture(page)).toEqual(wide);
	});

	for (const width of [320, 360, 390, 430])
		test(`the deepest trail fits a ${width} px screen, every entry a full touch target`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			const deepest = HEAT_PUMP_CLASSES.map((productClass) => productClass.id).sort(
				(a, b) => b.split('/').length - a.split('/').length,
			)[0];
			await open(page, deepest, 'svg');
			const entries = await stage(page)
				.locator('a[data-trail]')
				.evaluateAll((links) => links.map((link) => ({ box: link.getBoundingClientRect().toJSON() })));
			expect(entries).toHaveLength(deepest.split('/').length - 1);
			entries.forEach(({ box }, index) => {
				expect(box.left).toBeGreaterThanOrEqual(0);
				expect(box.right).toBeLessThanOrEqual(width);
				expect(box.height).toBeGreaterThanOrEqual(44);
				if (index > 0) expect(box.left).toBeGreaterThanOrEqual(entries[index - 1].box.right - 0.5);
			});
			expect(await fits(page)).toBe(true);
			// Two arrangements to a row one level up, each still a full touch target.
			await trailLink(page, deepest.slice(0, deepest.lastIndexOf('/'))).click();
			await settled(page, deepest.slice(0, deepest.lastIndexOf('/')));
			expect(await fits(page)).toBe(true);
		});

	for (const width of [320, 430])
		test(`at ${width} px a class taking focus comes to rest clear of the floating menu button`, async ({ page }) => {
			// Short enough that the last row starts under the button.
			await page.setViewportSize({ width, height: 560 });
			await open(page, 'heat-pump/air-to-water', 'svg');
			const menu = page.getByRole('button', { name: 'Open menu' });
			await expect(menu).toBeVisible();
			for (const child of childrenOf('heat-pump/air-to-water')) {
				await classLink(page, child.id).focus();
				const [link, button] = await Promise.all([classLink(page, child.id).boundingBox(), menu.boundingBox()]);
				if (!link || !button) throw new Error('no box');
				const overlaps =
					link.x < button.x + button.width &&
					link.x + link.width > button.x &&
					link.y < button.y + button.height &&
					link.y + link.height > button.y;
				expect(overlaps, child.id).toBe(false);
			}
		});

	test('on a screen narrower than any phone a trail name breaks at most once', async ({ page }) => {
		await page.setViewportSize({ width: 280, height: 800 });
		await open(page, 'heat-pump/air-to-water', 'svg');
		const lines = await stage(page)
			.locator('a[data-trail] span')
			.evaluateAll((names) =>
				names.map((name) =>
					Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)),
				),
			);
		expect(lines.length).toBeGreaterThan(0);
		for (const count of lines) expect(count).toBeLessThanOrEqual(2);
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

test.describe('motion', () => {
	const beats = (page: Page) =>
		stage(page)
			.getAttribute('data-beats')
			.then((keys) => (keys ? keys.split(' ') : []));
	const inMotion = (page: Page, timeout = 15_000) =>
		expect(stage(page)).toHaveAttribute('data-beats', /\S/, { timeout });
	const atRest = (page: Page, timeout = 15_000) => expect(stage(page)).toHaveAttribute('data-beats', '', { timeout });
	/** How often the stage's picture was redrawn over a stretch of time: SVG mutations, or WebGL frames. */
	const redraws = async (page: Page, milliseconds: number) => {
		const canvas = stage(page).locator('canvas');
		if ((await canvas.count()) > 0) {
			const before = Number(await canvas.getAttribute('data-frames'));
			await page.waitForTimeout(milliseconds);
			return Number(await canvas.getAttribute('data-frames')) - before;
		}
		return stage(page)
			.locator('svg')
			.first()
			.evaluate(
				(svg, wait) =>
					new Promise<number>((resolve) => {
						let count = 0;
						const observer = new MutationObserver((records) => {
							count += records.length;
						});
						observer.observe(svg, { subtree: true, childList: true, attributes: true });
						setTimeout(() => {
							observer.disconnect();
							resolve(count);
						}, wait);
					}),
				milliseconds,
			);
	};
	const chooseMotion = (page: Page, choice: 'on' | 'off') => page.locator(`[data-motion-choice="${choice}"]`).click();

	for (const render of ['svg', '3d'] as const) {
		test(`glyphs move in short beats, never more than two at once, and nothing is drawn in between: ${render}`, async ({
			page,
		}) => {
			await open(page, 'heat-pump', render, 'on');
			await expect(stage(page)).toHaveAttribute('data-motion', 'on');
			const seen = new Set<string>();
			let most = 0;
			let rests = 0;
			// One whole round of the four kinds and the lull after it.
			for (let sample = 0; sample < 70; sample++) {
				const now = await beats(page);
				for (const key of now) seen.add(key);
				most = Math.max(most, now.length);
				if (now.length === 0) rests++;
				await page.waitForTimeout(250);
			}
			expect(most).toBeGreaterThan(0);
			expect(most).toBeLessThanOrEqual(2);
			expect(seen.size).toBeGreaterThanOrEqual(3);
			expect(rests).toBeGreaterThan(8);
			// While something moves the picture is redrawn, and at rest it is not, not once.
			await inMotion(page);
			expect(await redraws(page, 600)).toBeGreaterThan(5);
			await atRest(page);
			await page.waitForTimeout(250);
			expect(await redraws(page, 1_500)).toBe(0);
		});
	}

	test('the off switch stops everything, is remembered, and the direction marks still say which way', async ({
		page,
	}) => {
		await open(page, 'heat-pump', 'svg', 'on');
		await inMotion(page);
		await chooseMotion(page, 'off');
		await expect(stage(page)).toHaveAttribute('data-motion', 'off');
		await atRest(page, 2_000);
		expect(await redraws(page, 2_500)).toBe(0);
		expect(await stage(page).locator('svg path[data-feature$="heating-direction"]').count()).toBeGreaterThan(0);
		expect(await page.evaluate((key) => localStorage.getItem(key), MOTION_KEY)).toBe('off');
		await page.reload();
		await hydrated(page);
		await expect(stage(page)).toHaveAttribute('data-motion', 'off');
		expect(await redraws(page, 2_500)).toBe(0);
		await chooseMotion(page, 'on');
		await inMotion(page);
	});

	test('reduced motion means no motion until the reader asks for it', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, 'heat-pump', 'svg', 'unchosen');
		await expect(stage(page)).toHaveAttribute('data-motion', 'off');
		expect(await redraws(page, 3_000)).toBe(0);
		expect(await beats(page)).toEqual([]);
		// Their own choice outranks the system's setting.
		await chooseMotion(page, 'on');
		await inMotion(page);
	});

	test('motion stops while the stage is off screen and while the tab is in the background', async ({ page }) => {
		await open(page, 'heat-pump', 'svg', 'on');
		await inMotion(page);
		// Off screen: a long page scrolled past the stage.
		await page.evaluate(() => {
			const spacer = document.createElement('div');
			spacer.style.height = '4000px';
			document.querySelector('main')?.append(spacer);
			window.scrollTo(0, document.documentElement.scrollHeight);
		});
		await atRest(page, 2_000);
		expect(await redraws(page, 6_000)).toBe(0);
		await page.evaluate(() => window.scrollTo(0, 0));
		await inMotion(page);
		// In the background: headless Chromium has no real tab to hide, so the page is told it is hidden.
		const hide = (hidden: boolean) =>
			page.evaluate((value) => {
				Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
				Object.defineProperty(document, 'visibilityState', {
					configurable: true,
					get: () => (value ? 'hidden' : 'visible'),
				});
				document.dispatchEvent(new Event('visibilitychange'));
			}, hidden);
		await hide(true);
		await atRest(page, 2_000);
		expect(await redraws(page, 6_000)).toBe(0);
		await hide(false);
		await inMotion(page);
	});

	test('a class unfolds out of a glyph in motion without a jump, and lands on the still picture', async ({ page }) => {
		await open(page, 'heat-pump/air-to-water', 'svg');
		const still = await picture(page);
		await open(page, 'heat-pump', 'svg', 'on');
		await chooseMotion(page, 'on');
		await inMotion(page);
		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump/air-to-water$`));
		// Motion comes back on the new stage once the unfold has settled.
		await inMotion(page);
		await chooseMotion(page, 'off');
		await atRest(page, 2_000);
		expect(await picture(page)).toEqual(still);
	});

	test('reversing an unfold that began in motion comes back to the still picture, with focus kept', async ({
		page,
	}) => {
		await open(page, 'heat-pump', 'svg');
		const still = await picture(page);
		await chooseMotion(page, 'on');
		await inMotion(page);
		await classLink(page, 'heat-pump/brine-to-water').click();
		await page.waitForTimeout(260);
		await page.goBack();
		await settled(page, 'heat-pump');
		await classLink(page, 'heat-pump/water-to-water').click();
		// The stage names the class asked for as soon as its address has loaded, moving glyphs or not.
		await expect(stage(page)).toHaveAttribute('data-class', 'heat-pump/water-to-water');
		await page.keyboard.press('Escape');
		await settled(page, 'heat-pump');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump$`));
		await chooseMotion(page, 'off');
		await atRest(page, 2_000);
		expect(await picture(page)).toEqual(still);
	});

	test('the class a reader points at or focuses shows what it does; the links themselves never move', async ({
		page,
	}) => {
		await open(page, 'heat-pump', 'svg', 'on');
		const link = classLink(page, 'heat-pump/water-to-water');
		const box = await link.boundingBox();
		await link.hover();
		await expect(stage(page)).toHaveAttribute('data-beats', /heat-pump\/water-to-water/, { timeout: 3_000 });
		expect(await link.boundingBox()).toEqual(box);
		await page.mouse.move(2, 2);
		await expect(stage(page)).not.toHaveAttribute('data-beats', /heat-pump\/water-to-water/, { timeout: 3_000 });
		// From the keyboard.
		await page.keyboard.press('Tab');
		await classLink(page, 'heat-pump/air-to-water').focus();
		await expect(stage(page)).toHaveAttribute('data-beats', /heat-pump\/air-to-water/, { timeout: 3_000 });
		await page.keyboard.press('Enter');
		await settled(page, 'heat-pump/air-to-water');
	});

	test('motion in SVG never loads the 3D engine', async ({ page }) => {
		await open(page, 'heat-pump', 'svg', 'on');
		await inMotion(page);
		await atRest(page);
		await expect(stage(page).locator('canvas')).toHaveCount(0);
		expect(await page.evaluate(() => '__THREE__' in window)).toBe(false);
	});

	test('a lost WebGL context hands motion over to SVG and takes it back', async ({ page }) => {
		await open(page, 'heat-pump', '3d', 'on');
		await inMotion(page);
		const lose = (restore: boolean) =>
			page.evaluate((back) => {
				const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="product-stage"] canvas');
				const kept = window as unknown as { loseContext?: WEBGL_lose_context | null };
				kept.loseContext ??= canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
				if (back) kept.loseContext?.restoreContext();
				else kept.loseContext?.loseContext();
			}, restore);
		await lose(false);
		await expect(stage(page)).toHaveAttribute('data-backend', 'svg');
		await atRest(page);
		await inMotion(page);
		expect(await redraws(page, 600)).toBeGreaterThan(5);
		await lose(true);
		await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
		await atRest(page);
		await inMotion(page);
	});

	test('only the classes on show move: a trail glyph stands still at every width', async ({ page }) => {
		for (const width of [320, 1280]) {
			await page.setViewportSize({ width, height: 800 });
			await open(page, 'heat-pump/air-to-water', 'svg', 'on');
			const shown = childrenOf('heat-pump/air-to-water').map((productClass) => productClass.id);
			const seen = new Set<string>();
			for (let sample = 0; sample < 40; sample++) {
				for (const key of await beats(page)) seen.add(key);
				await page.waitForTimeout(250);
			}
			expect(seen.size).toBeGreaterThan(0);
			expect([...seen].filter((key) => !shown.includes(key))).toEqual([]);
		}
	});

	test('on a phone a tap navigates while glyphs move, and the page never scrolls sideways', async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(String(error)));
		await open(page, 'heat-pump', 'svg', 'on');
		await inMotion(page);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
		await classLink(page, 'heat-pump/air-to-water').tap();
		await settled(page, 'heat-pump/air-to-water');
		await expect(page).toHaveURL(new RegExp(`${BASE}/heat-pump/air-to-water$`));
		expect(errors).toEqual([]);
		await context.close();
	});

	test('without scripts the glyphs are still and the direction marks are in the document', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(`${BASE}/heat-pump`);
		expect(await page.locator('svg path[data-feature$="heating-direction"]').count()).toBeGreaterThan(0);
		expect(await page.locator('svg path[data-feature$="brine-circulation"]').count()).toBeGreaterThan(0);
		await context.close();
	});

	test('thirty rounds of continuous motion leave memory and GPU buffers where they were', async ({ page }) => {
		test.setTimeout(600_000);
		await page.goto(`${BASE}/glyphs?motion=d&rate=60`);
		await page
			.getByRole('button', { name: /reject all/i })
			.click({ timeout: 5_000 })
			.catch(() => {});
		await expect(page.getByTestId('webgl-status')).toHaveAttribute('data-status', 'drawing');
		await page.getByTestId('motion-stages').scrollIntoViewIfNeeded();
		const counts = page.getByTestId('motion-webgl-counts');
		await expect(counts).not.toHaveAttribute('data-frames', '0');
		const session: CDPSession = await page.context().newCDPSession(page);
		const heap = async () => {
			await session.send('HeapProfiler.collectGarbage');
			return (await session.send('Runtime.getHeapUsage')).usedSize;
		};
		await page.waitForTimeout(8_000);
		const [before, buffers, frames] = [
			await heap(),
			await counts.getAttribute('data-buffers'),
			Number(await counts.getAttribute('data-frames')),
		];
		// Thirty turns of the fan at its stated 2.4 s.
		await page.waitForTimeout(72_000);
		const after = await heap();
		const drawn = Number(await counts.getAttribute('data-frames')) - frames;
		expect(drawn).toBeGreaterThan(200);
		await expect(counts).toHaveAttribute('data-buffers', buffers ?? '');
		expect(Number(await counts.getAttribute('data-draw-calls'))).toBeLessThanOrEqual(2);
		test.info().annotations.push({
			type: 'measured',
			description: `JS heap after GC: ${(before / 1e6).toFixed(1)} MB before, ${(after / 1e6).toFixed(1)} MB after ${drawn} frames of continuous motion`,
		});
		expect(after - before).toBeLessThan(5_000_000);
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

	test('mid-unfold, what parent and child share stays solid and what is new fades in', async ({ page }) => {
		await openLab(page, '?class=heat-pump/air-to-water&at=60');
		const paths = await page
			.getByTestId('stage-svg')
			.locator('svg path')
			.evaluateAll((drawn) =>
				drawn.map((path) => ({
					feature: path.getAttribute('data-feature') ?? '',
					opacity: path.getAttribute('fill-opacity'),
				})),
			);
		const housings = paths.filter((path) => /(^|\/)outdoor\/housing$|^housing$/.test(path.feature));
		expect(housings.length).toBeGreaterThan(0);
		for (const housing of housings) expect(housing.opacity, housing.feature).toBeNull();
		// The indoor monobloc's housing is the outdoor unit's, carried on: it is solid too.
		expect(paths.some((path) => path.feature === 'indoor/housing' && path.opacity === null)).toBe(true);
		// Circuits and crossings arrive by fading where they belong, never by growing.
		const arriving = paths.filter((path) => /refrigerant-circuit$|wall-crossing$/.test(path.feature));
		expect(arriving.length).toBeGreaterThan(0);
		for (const path of arriving) expect(Number(path.opacity), path.feature).toBeLessThan(1);
	});

	test('the size ladder draws each size with the detail it gets, unless told otherwise', async ({ page }) => {
		await openLab(page, '');
		const detail = () =>
			page
				.getByTestId('size-ladder')
				.locator('.ladder-row')
				.first()
				.locator('svg')
				.evaluateAll((pictures) => pictures.map((picture) => picture.querySelectorAll('path[data-detail]').length));
		const bySize = await detail();
		// 48 px is below the threshold; 72 px and up are not.
		expect(bySize[0]).toBe(0);
		for (const count of bySize.slice(1)) expect(count).toBeGreaterThan(0);
		await openLab(page, '?detail=compact');
		expect((await detail()).every((count) => count === 0)).toBe(true);
		await openLab(page, '?detail=full');
		expect((await detail()).every((count) => count > 0)).toBe(true);
	});

	test('a link reproduces a look, and the defaults come back on request', async ({ page }) => {
		await openLab(page, '?wall=61&transparency=hybrid');
		const sliders = page.getByTestId('look-sliders');
		await expect(sliders).toContainText('61 %');
		await expect(page.getByTestId('look-link')).toHaveAttribute('href', '?transparency=hybrid&wall=61');
		await page.getByRole('button', { name: 'Restore defaults' }).first().click();
		await expect(page.getByTestId('look-link')).toHaveAttribute('href', '?');
		await expect(sliders).not.toContainText('61 %');
	});

	test('context recedes in the standard look and stays solid when transparency is off', async ({ page }) => {
		const seeThrough = () => page.getByTestId('stage-svg').locator('svg path[fill-opacity]').count();
		await openLab(page, '?class=heat-pump');
		expect(await seeThrough()).toBeGreaterThan(0);
		await openLab(page, '?class=heat-pump&transparency=none');
		expect(await seeThrough()).toBe(0);
	});
	for (const query of ['?motion=d&moment=0.9', '?motion=d&moment=1.7&of=heat-pump/air-to-water&stage=dark']) {
		test(`both backends draw the same moment of motion: ${query}`, async ({ page }) => {
			await page.setViewportSize({ width: 1280, height: 900 });
			await openLab(page, query);
			const svg = await page.getByTestId('motion-svg').screenshot();
			const webgl = await page.getByTestId('motion-webgl').screenshot();
			expect(await differing(page, svg, webgl)).toBeLessThan(0.012);
		});
	}

	test('a moment of motion is the same picture whenever it is asked for, and differs from rest', async ({ page }) => {
		const paths = () =>
			page
				.getByTestId('motion-svg')
				.locator('svg path')
				.evaluateAll((all) => all.map((path) => `${path.getAttribute('d')} ${path.getAttribute('fill-opacity')}`));
		await openLab(page, '?motion=d&moment=1.3');
		const first = await paths();
		await openLab(page, '?motion=a&moment=1.3');
		const rest = await paths();
		await openLab(page, '?motion=d&moment=1.3');
		expect(await paths()).toEqual(first);
		expect(first).not.toEqual(rest);
	});

	test('pause holds the picture, and motion goes on from rest when it is released', async ({ page }) => {
		await openLab(page, '?motion=c&moment=0.5');
		const pictures = () => page.getByTestId('motion-pictures').textContent().then(Number);
		const held = await pictures();
		await page.waitForTimeout(1_500);
		expect(await pictures()).toBe(held);
		await page.getByTestId('motion-section').getByRole('switch', { name: /pause/i }).click();
		await expect(page.getByTestId('motion-stages')).toHaveAttribute('data-beats', /\S/);
		await expect.poll(pictures).toBeGreaterThan(held + 10);
	});
});

test.describe('technology explainers', () => {
	const explainer = (page: Page) => page.getByTestId('explainer');
	const dialog = (page: Page) => page.locator('.explainer-dialog');
	const explainLink = (page: Page, id: string) => stage(page).locator(`a[data-explain="${id}"]:visible`);
	const token = (id: string) => id.replaceAll('/', '.');
	const drawn = (page: Page) =>
		explainer(page)
			.locator('svg path')
			.evaluateAll((paths) => paths.map((path) => `${path.getAttribute('d')} ${path.getAttribute('fill-opacity')}`));
	/** Opens `id` with the explanation of `subject` already asked for by the address. */
	const openExplained = async (page: Page, id: string, subject: string, shown = '', render: 'svg' | '3d' = 'svg') => {
		// With an explanation open the stage keeps to SVG, so `open` is not asked to wait for 3D.
		if (render === '3d')
			await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [RENDER_KEY, render]);
		await open(page, `${id}?explain=${token(subject)}${shown}`, render === '3d' ? undefined : render);
		await expect(dialog(page)).toBeVisible();
		await expect(explainer(page)).toHaveAttribute('data-subject', subject);
	};

	test('every class on show has its own explain control, and using it does not navigate', async ({ page }) => {
		const id = 'heat-pump/air-to-water';
		await open(page, id, 'svg');
		const expected = [...['heat-pump', id], ...childrenOf(id).map((kind) => kind.id)];
		await expect(stage(page).locator('a[data-explain]:visible')).toHaveCount(expected.length);
		for (const each of expected) await expect(explainLink(page, each)).toHaveAccessibleName(`Explain ${labelOf(each)}`);

		const split = `${id}/split`;
		await explainLink(page, split).click();
		await expect(dialog(page)).toBeVisible();
		await expect(explainer(page)).toHaveAttribute('data-subject', split);
		await expect(page).toHaveURL(new RegExp(`${BASE}/${id}\\?explain=${token(split)}$`));
		await expect(stage(page)).toHaveAttribute('data-class', id);
	});

	test('a leaf class explains itself and its ancestors without leaving it', async ({ page }) => {
		const leaf = 'heat-pump/air-to-water/split';
		const kinds = childrenOf(leaf);
		const id = kinds.length === 0 ? leaf : kinds[0].id;
		await open(page, id, 'svg');
		await expect(explainLink(page, id)).toHaveCount(1);
		await explainLink(page, 'heat-pump').click();
		await expect(explainer(page)).toHaveAttribute('data-subject', 'heat-pump');
		await expect(stage(page)).toHaveAttribute('data-class', id);
	});

	test('the dialog is modal, named, holds the focus, and Escape gives the focus back', async ({ page }) => {
		const id = 'heat-pump/air-to-water';
		await open(page, id, 'svg');
		await explainLink(page, id).focus();
		await page.keyboard.press('Enter');
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toHaveAttribute('role', 'dialog');
		await expect(dialog(page)).toHaveAccessibleName(labelOf(id));
		await expect(explainer(page)).toBeVisible();
		expect(await dialog(page).evaluate((element) => element.contains(document.activeElement))).toBe(true);
		// The focus stays inside however often Tab is pressed.
		for (let press = 0; press < 40; press++) await page.keyboard.press('Tab');
		expect(await dialog(page).evaluate((element) => element.contains(document.activeElement))).toBe(true);

		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${BASE}/${id}$`));
		await expect(explainLink(page, id)).toBeFocused();
		await expect(stage(page)).toHaveAttribute('data-class', id);
	});

	test('Back closes the explanation, Forward opens it again, and the close button closes it', async ({ page }) => {
		const id = 'heat-pump';
		await open(page, id, 'svg');
		await explainLink(page, id).click();
		await expect(explainer(page)).toBeVisible();
		await page.goBack();
		await expect(dialog(page)).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${BASE}/${id}$`));
		await page.goForward();
		await expect(explainer(page)).toHaveAttribute('data-subject', id);
		await dialog(page).getByRole('button', { name: 'Close', exact: true }).click();
		await expect(dialog(page)).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${BASE}/${id}$`));
		await expect(stage(page)).toHaveAttribute('data-class', id);
	});

	test('a link opens one explanation in one mode at one step, and closing it leaves the class', async ({ page }) => {
		const id = 'heat-pump/air-to-water';
		const split = `${id}/split`;
		await openExplained(page, id, split, '&mode=exploded&step=compression&paused=1');
		await expect(explainer(page)).toHaveAttribute('data-mode', 'exploded');
		await expect(explainer(page)).toHaveAttribute('data-step', 'compression');
		await expect(explainer(page)).toHaveAttribute('data-playing', 'false');
		await expect(page.getByTestId('explainer-step')).toContainText('compress');
		const first = await drawn(page);
		await page.reload();
		await expect(dialog(page)).toBeVisible();
		await expect(explainer(page)).toHaveAttribute('data-step', 'compression');
		await expect.poll(() => drawn(page)).toEqual(first);

		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
		await expect(page).toHaveURL(new RegExp(`${BASE}/${id}$`));
	});

	test('every class of the hierarchy has an explanation', async ({ page }) => {
		await open(page, '', 'svg');
		for (const productClass of HEAT_PUMP_CLASSES) {
			await page.goto(`${BASE}/${productClass.id}?explain=${token(productClass.id)}&paused=1`);
			await expect(explainer(page)).toHaveAttribute('data-subject', productClass.id);
			expect((await page.getByTestId('explainer-summary').innerText()).length).toBeGreaterThan(40);
			expect(await explainer(page).locator('svg path').count()).toBeGreaterThan(10);
			const qualification = page.getByTestId('explainer-qualification');
			await expect(qualification).toHaveCount(productClass.depiction === 'settled' ? 0 : 1);
		}
	});

	test('without scripts the explanation is in the page, with its picture', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(`${BASE}/heat-pump/air-to-water?explain=heat-pump.air-to-water`);
		const inline = page.getByTestId('explained-inline');
		await expect(inline.getByRole('heading', { level: 2 })).toHaveText('Air-to-Water');
		await expect(inline.getByTestId('explainer-summary')).not.toBeEmpty();
		await expect(inline.locator('[data-step-choice]')).toHaveCount(5);
		await expect(inline.locator('[data-element-choice]').first()).toBeVisible();
		expect(await inline.locator('svg path').count()).toBeGreaterThan(10);
		await context.close();
	});

	test('nothing of an explanation is sent until one is asked for', async ({ page }) => {
		const scripts = new Set<string>();
		const bodies: string[] = [];
		page.on('response', async (response) => {
			const url = response.url();
			if (response.request().resourceType() === 'script') scripts.add(url.split('?')[0]);
			if (url.includes(BASE) && !/\.(js|css|svelte|ts|woff2?)(\?|$)/.test(url))
				bodies.push(await response.text().catch(() => ''));
		});
		const phrase = 'delivers it at a higher temperature';
		await open(page, 'heat-pump', 'svg');
		await classLink(page, 'heat-pump/air-to-water').click();
		await settled(page, 'heat-pump/air-to-water');
		await trailLink(page, 'heat-pump').click();
		await settled(page, 'heat-pump');
		expect(bodies.length).toBeGreaterThan(0);
		expect(bodies.some((body) => body.includes(phrase))).toBe(false);
		expect(await page.content()).not.toContain(phrase);
		const before = new Set(scripts);

		await explainLink(page, 'heat-pump').click();
		await expect(explainer(page)).toBeVisible();
		await expect(page.getByTestId('explainer-summary')).toContainText(phrase);
		expect([...scripts].filter((url) => !before.has(url)).length).toBeGreaterThan(0);
		// The SVG preference still never evaluates three.js, in the explanation as on the stage.
		await expect(explainer(page)).toHaveAttribute('data-backend', 'svg');
		await expect(page.locator('canvas')).toHaveCount(0);
		expect(await page.evaluate(() => '__THREE__' in window)).toBe(false);
	});

	test('one canvas at a time: the stage gives its own up while an explanation is open', async ({ page }) => {
		const id = 'heat-pump';
		await open(page, id, '3d');
		await expect(page.locator('canvas')).toHaveCount(1);
		for (let cycle = 0; cycle < 3; cycle++) {
			await explainLink(page, id).click();
			await expect(explainer(page)).toHaveAttribute('data-backend', 'webgl');
			await expect(stage(page).locator('canvas')).toHaveCount(0);
			await expect(page.locator('canvas')).toHaveCount(1);
			await page.keyboard.press('Escape');
			await expect(dialog(page)).toHaveCount(0);
			await expect(stage(page)).toHaveAttribute('data-backend', 'webgl');
			await expect(page.locator('canvas')).toHaveCount(1);
		}
	});

	test('the stage rests while an explanation is open, and moves again when it closes', async ({ page }) => {
		const id = 'heat-pump';
		await open(page, id, 'svg', 'on');
		await expect(stage(page)).toHaveAttribute('data-beats', /\S/);
		await explainLink(page, id).click();
		await expect(explainer(page)).toBeVisible();
		await expect(stage(page)).toHaveAttribute('data-beats', '');
		// Longer than a whole round and its lull: no beat starts under the dialog.
		const still = await picture(page);
		for (let sample = 0; sample < 32; sample++) {
			await page.waitForTimeout(500);
			expect(await stage(page).getAttribute('data-beats')).toBe('');
		}
		expect(await picture(page)).toEqual(still);
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
		await expect(stage(page)).toHaveAttribute('data-beats', /\S/);
	});

	test('a paused sequence draws nothing, and Play moves it on', async ({ page }) => {
		const id = 'heat-pump';
		await openExplained(page, id, id, '&paused=1', '3d');
		await expect(explainer(page)).toHaveAttribute('data-backend', 'webgl');
		const canvas = explainer(page).locator('canvas');
		const frames = () => canvas.getAttribute('data-frames').then(Number);
		const elapsed = () => explainer(page).getAttribute('data-elapsed').then(Number);
		await expect(explainer(page)).toHaveAttribute('data-playing', 'false');
		await expect
			.poll(async () => {
				const first = await frames();
				await page.waitForTimeout(400);
				return (await frames()) - first;
			})
			.toBe(0);
		expect(await elapsed()).toBe(0);

		await explainer(page).locator('[data-play="toggle"]').click();
		await expect(explainer(page)).toHaveAttribute('data-playing', 'true');
		await expect.poll(elapsed).toBeGreaterThan(0);
		const held = await frames();
		await expect.poll(frames).toBeGreaterThan(held);
		await explainer(page).locator('[data-play="toggle"]').click();
		await expect(explainer(page)).toHaveAttribute('data-playing', 'false');
		const stopped = await elapsed();
		await page.waitForTimeout(500);
		expect(await elapsed()).toBe(stopped);

		// Dragging turns the 3D picture; the reset control puts it back.
		const box = await canvas.boundingBox();
		if (!box) throw new Error('no canvas');
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 4 });
		await page.mouse.up();
		await expect(explainer(page)).not.toHaveAttribute('data-turn', '0.00');
		await explainer(page).locator('[data-view="reset"]').click();
		await expect(explainer(page)).toHaveAttribute('data-turn', '0.00');
	});

	test('modes, steps, elements and speed change the picture and the address', async ({ page }) => {
		const id = 'heat-pump/air-to-water';
		await openExplained(page, id, id, '&paused=1');
		const shown = explainer(page);
		const revealed = await drawn(page);

		await shown.locator('[data-mode-choice="assembled"]').click();
		await expect(shown).toHaveAttribute('data-mode', 'assembled');
		await expect(shown.locator('[data-mode-choice="assembled"]')).toHaveAttribute('aria-pressed', 'true');
		await expect(page).toHaveURL(/mode=assembled/);
		await expect.poll(() => drawn(page)).not.toEqual(revealed);
		await shown.locator('[data-mode-choice="exploded"]').click();
		await expect(page).toHaveURL(/mode=exploded/);
		await shown.locator('[data-mode-choice="revealed"]').click();
		await expect(page).not.toHaveURL(/mode=/);
		await expect.poll(() => drawn(page)).toEqual(revealed);

		await shown.locator('[data-step-choice="condensation"]').click();
		await expect(shown).toHaveAttribute('data-step', 'condensation');
		await expect(shown.locator('[data-step-choice="condensation"]')).toHaveAttribute('aria-current', 'step');
		await expect(page).toHaveURL(/step=condensation/);
		await expect(page.getByTestId('explainer-step')).toContainText('Step 3 of 4');
		await expect.poll(() => drawn(page)).not.toEqual(revealed);
		await shown.locator('[data-play="next"]').click();
		await expect(shown).toHaveAttribute('data-step', 'expansion');
		await shown.locator('[data-play="previous"]').click();
		await expect(shown).toHaveAttribute('data-step', 'condensation');
		await shown.locator('[data-step-choice=""]').click();
		await expect(shown).toHaveAttribute('data-step', '');
		await expect(page).not.toHaveURL(/step=/);

		await shown.locator('[data-element-choice="compressor"]').click();
		await expect(shown).toHaveAttribute('data-element', 'compressor');
		await expect(shown.locator('[data-element-choice="compressor"]')).toHaveAttribute('aria-pressed', 'true');
		await expect(page).toHaveURL(/element=compressor/);
		await expect.poll(() => drawn(page)).not.toEqual(revealed);
		await shown.locator('[data-element-choice="compressor"]').click();
		await expect(shown).toHaveAttribute('data-element', '');

		await shown.locator('[data-speed="2"]').click();
		await expect(shown.locator('[data-speed="2"]')).toHaveAttribute('aria-pressed', 'true');
		await shown.locator('[data-view="zoom-in"]').click();
		await expect(shown).not.toHaveAttribute('data-zoom', '1.00');
		await shown.locator('[data-view="reset"]').click();
		await expect(shown).toHaveAttribute('data-zoom', '1.00');

		await shown.locator('[data-play="toggle"]').click();
		await expect.poll(() => shown.getAttribute('data-elapsed').then(Number)).toBeGreaterThan(0);
		await shown.locator('[data-play="toggle"]').click();
		await shown.locator('[data-play="restart"]').click();
		await expect(shown).toHaveAttribute('data-elapsed', '0.00');
	});

	test('a sequence starts by itself, except for a reader who asked for less motion', async ({ page }) => {
		const id = 'heat-pump';
		await openExplained(page, id, id);
		await expect(explainer(page)).toHaveAttribute('data-playing', 'true');
		await expect(explainer(page).locator('[data-play="toggle"]')).toHaveAccessibleName('Pause');

		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.reload();
		await expect(dialog(page)).toBeVisible();
		await expect(explainer(page)).toHaveAttribute('data-playing', 'false');
		await page.waitForTimeout(600);
		await expect(explainer(page)).toHaveAttribute('data-elapsed', '0.00');
		await expect(explainer(page).locator('[data-play="toggle"]')).toHaveAccessibleName('Play');
	});

	for (const width of [320, 390]) {
		test(`on a ${width} px phone the dialog fills the screen and the controls fit`, async ({ page }) => {
			await page.setViewportSize({ width, height: 740 });
			const id = 'heat-pump/air-to-water';
			await open(page, id, 'svg');
			const controls = await stage(page)
				.locator('a[data-explain]:visible')
				.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()));
			expect(controls.length).toBeGreaterThan(2);
			for (const [index, box] of controls.entries()) {
				expect(box.left).toBeGreaterThanOrEqual(0);
				expect(box.right).toBeLessThanOrEqual(width);
				for (const other of controls.slice(index + 1))
					expect(
						box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top,
					).toBe(true);
			}

			await explainLink(page, id).click();
			await expect(explainer(page)).toBeVisible();
			const box = await dialog(page).boundingBox();
			expect(box?.x).toBe(0);
			expect(box?.width).toBe(width);
			expect(box?.height).toBe(740);
			expect(await dialog(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
			// The picture stays in view while the text scrolls under it.
			await explainer(page).locator('[data-element-choice]').last().scrollIntoViewIfNeeded();
			await expect(explainer(page).locator('svg').first()).toBeInViewport();
			// Pausing and closing stay in reach however far the text has scrolled.
			await expect(explainer(page).locator('[data-play="toggle"]')).toBeInViewport();
			await expect(dialog(page).locator('[data-dialog-close]')).toBeInViewport();
			await dialog(page).locator('[data-dialog-close]').click();
			await expect(dialog(page)).toHaveCount(0);
		});
	}

	for (const render of ['svg', '3d'] as const) {
		test(`a part picked in the picture is the part the text explains (${render})`, async ({ page: first }) => {
			let page = first;
			const id = 'heat-pump/air-to-water';
			// Where the compressor is drawn, found on the SVG picture; the 3D view at rest draws it there too.
			await openExplained(page, id, id, '&paused=1');
			await page
				.getByRole('button', { name: /reject all/i })
				.click({ timeout: 5_000 })
				.catch(() => {});
			const target = await explainer(page).locator('svg path[data-feature="compressor"]').first().boundingBox();
			if (!target) throw new Error('no compressor drawn');
			if (render === '3d') {
				// A fresh page: the first one's start-up script would put SVG back on a reload.
				const shown = await page.context().newPage();
				await page.close();
				page = shown;
				await openExplained(page, id, id, '&paused=1', '3d');
				await expect(explainer(page)).toHaveAttribute('data-backend', 'webgl');
			}
			await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
			await expect(explainer(page)).toHaveAttribute('data-element', 'compressor');
			await expect(explainer(page)).toHaveAttribute('data-step', 'compression');
			await expect(explainer(page).locator('[data-element-choice="compressor"]')).toHaveAttribute(
				'aria-pressed',
				'true',
			);
			await expect(page.getByTestId('explainer-focus')).toContainText('Compressor');
			// The same part again lets it go; picking from the list is the same pick.
			await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
			await expect(explainer(page)).toHaveAttribute('data-element', '');
			await explainer(page).locator('[data-element-choice="condenser"]').click();
			await expect(page.getByTestId('explainer-focus')).toContainText('Condenser');
		});
	}

	test('the section shows what a cut through an element shows, and only in the sectioned mode', async ({ page }) => {
		const id = 'heat-pump/air-to-water';
		await openExplained(page, id, id, '&paused=1&step=compression');
		const shown = explainer(page);
		await expect(shown.locator('svg path[data-feature="compressor-mechanism"]')).toHaveCount(0);
		await shown.locator('[data-mode-choice="sectioned"]').click();
		await expect(shown).toHaveAttribute('data-mode', 'sectioned');
		await expect(page).toHaveURL(/mode=sectioned/);
		expect(await shown.locator('svg path[data-feature="compressor-mechanism"]').count()).toBeGreaterThan(0);
		expect(await shown.locator('svg path[data-feature="condenser-channels"]').count()).toBeGreaterThan(0);
		await expect(shown.locator('svg path[data-feature="compressor"]')).toHaveCount(0);
		// What the refrigerant does in the step is said beside the picture, and the colours are named as a convention.
		await expect(page.getByTestId('explainer-medium')).toContainText('low pressure');
		await expect(page.getByTestId('explainer-medium')).toContainText('high pressure');
		await expect(shown.locator('[data-basis="simplification"]').first()).toBeVisible();
	});

	test('a German reader gets the explanation in German, from the same definition', async ({ page }) => {
		await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [RENDER_KEY, 'svg']);
		await page.goto(`/de${BASE}/heat-pump?explain=heat-pump&paused=1&step=compression`);
		await expect(explainer(page)).toHaveAttribute('data-subject', 'heat-pump');
		await expect(page.getByTestId('explainer-summary')).toContainText('Wärme');
		await expect(page.getByTestId('explainer-step')).toContainText('Verdichter');
		await expect(explainer(page).locator('[data-element-choice="compressor"]')).toHaveText('Verdichter');
		// References are cited as published.
		await expect(explainer(page).getByRole('link', { name: 'How does a heat pump work?' })).toBeVisible();
	});

	test('the consent banner can be answered above an open explanation', async ({ page }) => {
		await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [RENDER_KEY, 'svg']);
		await page.goto(`${BASE}/heat-pump?explain=heat-pump&paused=1`);
		await expect(explainer(page)).toBeVisible();
		await page.getByRole('button', { name: /reject all/i }).click();
		await expect(page.getByRole('button', { name: /reject all/i })).toHaveCount(0);
		await expect(explainer(page)).toBeVisible();
		await expect(page).toHaveURL(/explain=heat-pump/);
		// Answering the banner is not a wish to close; the very next Escape is.
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toHaveCount(0);
	});

	test('the laboratory lists every explainer without findings and its links reproduce a view', async ({ page }) => {
		await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [RENDER_KEY, 'svg']);
		await page.goto(`${BASE}/glyphs?explain=heat-pump.air-to-water.split`);
		await page
			.getByRole('button', { name: /reject all/i })
			.click({ timeout: 5_000 })
			.catch(() => {});
		const sheet = page.getByTestId('explainer-sheet');
		await expect(sheet.locator('tbody tr')).toHaveCount(HEAT_PUMP_CLASSES.length);
		await expect(sheet.locator('td[data-problems]:not([data-problems="0"])')).toHaveCount(0);
		await expect(explainer(page)).toHaveAttribute('data-subject', 'heat-pump/air-to-water/split');

		await page.locator('[data-view-link="exploded/expansion"]').click();
		await expect(explainer(page)).toHaveAttribute('data-mode', 'exploded');
		await expect(explainer(page)).toHaveAttribute('data-step', 'expansion');
		await expect(explainer(page)).toHaveAttribute('data-playing', 'false');
		const first = await drawn(page);
		await page.reload();
		await expect(explainer(page)).toHaveAttribute('data-step', 'expansion');
		await expect.poll(() => drawn(page)).toEqual(first);
	});
});
