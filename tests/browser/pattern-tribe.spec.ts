import { expect, test } from './fixed-conditions.ts';
import { samplePost, serveTribe } from './tribe-sample.ts';

for (const [path, name] of [
	['/docs/pattern-library/comments', 'Comments'],
	['/de/docs/pattern-library/comments', 'Comments'],
] as const) {
	test(`asks for the tribe of a pattern only when it is opened at ${path}`, async ({ page }) => {
		const sample = await serveTribe(page, { posts: [samplePost('one')] });
		await page.goto(path, { waitUntil: 'load' });
		await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
		const entry = page.getByRole('main').getByRole('button', { name: /^Tribe/ });
		await expect(entry).toHaveCount(1);
		await entry.hover();
		await page.waitForTimeout(500);
		expect(sample.requests).toEqual([]);

		await expect(async () => {
			await entry.click({ timeout: 2_000 });
			await expect(page.getByTestId('tribe')).toHaveAttribute('aria-busy', 'false', { timeout: 3_000 });
		}).toPass();
		expect(sample.requests).toEqual(['GET /api/tribe?type=pattern&id=comments']);
		await expect(page.getByTestId('tribe')).toContainText('Words of one');
		await expect(page.locator('[data-tribe-action=age]')).toHaveCount(0);
		await expect(page.locator('[data-tribe-action=follow]')).toHaveCount(1);
	});
}
