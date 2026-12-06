import { expect, type Page, test } from '@playwright/test';

/**
 * Adaptive Spatial Rendering's second exhibit on `/showcases/3d`: a parcel's route through a
 * sorting hall, drawn by the glyph kernel the product browser uses, as SVG and as WebGL side by
 * side. The pattern itself is `docs/blueprint/3d/adaptive-spatial-rendering.md`.
 *
 * The demonstration states its step on its root (`data-step`, `data-moving`) and the WebGL status
 * on its caption (`data-status`); the canvas counts its frames (`data-frames`).
 */

const HUB = '/showcases/3d';
const demo = (page: Page) => page.getByTestId('parcel-route-demo');
const svgPicture = (page: Page) => page.getByTestId('parcel-route-svg').locator('svg path');
const webglStatus = (page: Page) => page.getByTestId('parcel-route-webgl-status');
const parcelPath = (page: Page) =>
	page.getByTestId('parcel-route-svg').locator('path[data-feature="parcel"]').first().getAttribute('d');

async function openDemo(page: Page) {
	await page.goto(HUB);
	await page.getByRole('heading', { name: /Adaptive Spatial Rendering, beyond products/ }).scrollIntoViewIfNeeded();
	await expect(demo(page)).toBeVisible();
	await expect(demo(page)).toHaveAttribute('data-step', 'inbound');
}

async function stepTo(page: Page, name: string, step: string) {
	await demo(page).getByRole('radio', { name }).click();
	await expect(demo(page)).toHaveAttribute('data-step', step);
	await expect(demo(page)).not.toHaveAttribute('data-moving');
}

test.describe('adaptive spatial rendering on the 3D hub', () => {
	test('the hub links the pattern next to its first exhibit', async ({ page }) => {
		await page.goto(HUB);
		await expect(page.locator('a[href$="/docs/blueprint/3d/adaptive-spatial-rendering"]')).toBeVisible();
		await expect(page.locator('a[href$="/showcases/3d/product-browser"]').first()).toBeVisible();
	});

	test('nothing of the demonstration is fetched before its section is in view', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 600 });
		await page.goto(HUB);
		await expect(page.getByRole('heading', { name: /Adaptive Spatial Rendering, beyond products/ })).toBeAttached();
		await page.waitForTimeout(1_000);
		await expect(demo(page)).toHaveCount(0);
	});

	test('a process step drives both pictures from one pose, and the parcel travels without a jump', async ({ page }) => {
		await openDemo(page);
		expect(await svgPicture(page).count()).toBeGreaterThan(10);
		await expect(webglStatus(page)).toHaveAttribute('data-status', 'drawing');
		const atInbound = await parcelPath(page);

		await stepTo(page, 'Scanned', 'scanned');
		const atScanned = await parcelPath(page);
		expect(atScanned).not.toEqual(atInbound);
		await expect(page.getByTestId('parcel-route-svg').locator('path[data-feature="scan"]')).not.toHaveCount(0);

		await stepTo(page, 'Stored', 'stored');
		await expect(page.getByTestId('parcel-route-svg').locator('path[data-feature="scan"]')).toHaveCount(0);
		// Back to the start lands on exactly the first picture: the state, not a history of frames.
		await stepTo(page, 'Arrives', 'inbound');
		expect(await parcelPath(page)).toEqual(atInbound);
	});

	test('the canvas draws only while the state changes', async ({ page }) => {
		await openDemo(page);
		await expect(webglStatus(page)).toHaveAttribute('data-status', 'drawing');
		const canvas = page.getByTestId('parcel-route-webgl').locator('canvas');
		const frames = () => canvas.getAttribute('data-frames').then(Number);
		await page.waitForTimeout(500);
		const resting = await frames();
		await page.waitForTimeout(1_500);
		expect(await frames()).toBe(resting);
		await stepTo(page, 'Scanned', 'scanned');
		const after = await frames();
		expect(after).toBeGreaterThan(resting);
		await page.waitForTimeout(1_000);
		expect(await frames()).toBe(after);
	});

	test('without WebGL the SVG carries the demonstration alone and no canvas is made', async ({ page }) => {
		await page.addInitScript(() => {
			const original = HTMLCanvasElement.prototype.getContext;
			HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
				return kind.startsWith('webgl')
					? null
					: (original as (...args: unknown[]) => unknown).call(this, kind, ...rest);
			} as typeof original;
		});
		await openDemo(page);
		await expect(webglStatus(page)).toHaveAttribute('data-status', 'unavailable');
		await expect(page.getByTestId('parcel-route-webgl').locator('canvas')).toHaveCount(0);
		await stepTo(page, 'Stored', 'stored');
		expect(await svgPicture(page).count()).toBeGreaterThan(10);
		await expect(page.getByTestId('parcel-route-webgl').locator('canvas')).toHaveCount(0);
	});

	test('a lost WebGL context leaves the SVG picture and the state untouched', async ({ page }) => {
		await openDemo(page);
		await expect(webglStatus(page)).toHaveAttribute('data-status', 'drawing');
		await page
			.getByTestId('parcel-route-webgl')
			.locator('canvas')
			.evaluate((canvas: HTMLCanvasElement) =>
				canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(),
			);
		await expect(webglStatus(page)).toHaveAttribute('data-status', 'context-lost');
		await stepTo(page, 'Scanned', 'scanned');
		expect(await svgPicture(page).count()).toBeGreaterThan(10);
	});

	test('reduced motion changes the picture at once', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openDemo(page);
		await demo(page).getByRole('radio', { name: 'Stored' }).click();
		await expect(demo(page)).toHaveAttribute('data-step', 'stored');
		await expect(demo(page)).not.toHaveAttribute('data-moving');
	});
});
