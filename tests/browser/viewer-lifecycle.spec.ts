import { expect, type Page, test } from '@playwright/test';

/** One more than the 16 GPU contexts Chromium keeps, less the gallery's own four. */
const OPENINGS = 13;

const GALLERY = '.canvas-container canvas';
const VIEWER = '.viewer-content';

const lostPictures = (page: Page) =>
	page
		.locator(GALLERY)
		.evaluateAll(
			(canvases) =>
				canvases.filter((canvas) => (canvas as HTMLCanvasElement).getContext('webgl2')?.isContextLost() !== false)
					.length,
		);

async function openGallery(page: Page) {
	await page.goto('/showcases/3d');
	await expect(page.locator(GALLERY)).toHaveCount(4);
	await page
		.getByRole('button', { name: 'Reject all' })
		.click({ timeout: 5000 })
		.catch(() => {});
}

async function openViewer(page: Page, model: string) {
	await page.getByRole('button', { name: `View ${model} in 3D viewer` }).click();
	await expect(page.locator(`${VIEWER} canvas`)).toBeVisible();
}

async function closeViewer(page: Page) {
	await page.keyboard.press('Escape');
	await expect(page.locator(VIEWER)).toHaveCount(0);
}

test.describe('model viewer lifecycle', () => {
	test.use({ contextOptions: { reducedMotion: 'reduce' } });

	test('opening viewers again and again leaves the gallery its pictures', async ({ page }) => {
		await openGallery(page);
		for (let opening = 0; opening < OPENINGS; opening++) {
			const loaded = page.waitForResponse('**/RobotExpressive.glb');
			await openViewer(page, 'Robot Expressive');
			await loaded;
			await closeViewer(page);
		}
		expect(await lostPictures(page)).toBe(0);
	});

	test('a viewer closed before its model arrives raises nothing and opens again', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await openGallery(page);
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		await page.route('**/Fox.glb', async (route) => {
			await held;
			await route.continue();
		});
		await openViewer(page, 'Fox');
		await closeViewer(page);
		const arrived = page.waitForResponse('**/Fox.glb');
		release();
		await arrived;
		await openViewer(page, 'Fox');
		await expect(page.getByRole('button', { name: 'Walk' })).toBeVisible();
		expect(errors).toEqual([]);
		expect(await lostPictures(page)).toBe(0);
	});

	test('without WebGL the viewer says so', async ({ page }) => {
		await page.addInitScript(() => {
			HTMLCanvasElement.prototype.getContext = () => null;
		});
		await page.goto('/showcases/3d/fox');
		await expect(page.getByText('3D scene unavailable')).toBeVisible();
	});
});
