import { expect, type Page, test } from '@playwright/test';

const demo = (page: Page) => page.locator('#wasm-boundary .demo');

async function openShowcase(page: Page): Promise<{ open: () => number }> {
	let open = 0;
	page.on('worker', (worker) => {
		if (!worker.url().includes('kernel-bench')) return;
		open += 1;
		worker.on('close', () => {
			open -= 1;
		});
	});
	await page.goto('/showcases/wasm');
	await page.waitForLoadState('load');
	await expect(demo(page).getByRole('button')).toBeEnabled();
	return { open: () => open };
}

test('the boundary comparison completes in a worker and releases it', async ({ page }) => {
	const workers = await openShowcase(page);
	const started = page.waitForEvent('worker');
	await demo(page).getByRole('button').click();
	expect((await started).url()).toContain('kernel-bench');
	await expect(demo(page).locator('.lane-value')).toHaveCount(3);
	await expect(demo(page).locator('.verdict')).not.toHaveClass(/bad/);
	await expect(demo(page).getByRole('button')).toBeEnabled();
	await expect.poll(workers.open).toBe(0);
});

test('leaving the page during a comparison ends it', async ({ page }) => {
	const workers = await openShowcase(page);
	const started = page.waitForEvent('worker');
	await demo(page).getByRole('button').click();
	await started;
	await page
		.locator('main a[href="/showcases"]')
		.first()
		.evaluate((link: HTMLAnchorElement) => link.click());
	await expect(demo(page)).toHaveCount(0);
	await expect.poll(workers.open).toBe(0);
});
