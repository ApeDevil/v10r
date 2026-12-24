import { expect, test } from '@playwright/test';

test('a signed-out visitor gets the browser-only Desk with sample content', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const response = await page.goto('/showcases/desk');
	expect(response?.status()).toBe(200);
	await expect(page.getByTestId('guest-desk')).toBeVisible();
	await expect(page.getByTestId('guest-notes')).toContainText('Release notes');
	await expect(page.getByTestId('guest-assistant')).toContainText('What does the budget sheet show?');
	const signIn = page.getByTestId('guest-assistant').getByRole('link', { name: 'Sign in to chat' });
	await expect(signIn).toHaveAttribute('href', /\/auth\/login\?returnTo=%2Fshowcases%2Fdesk%3Fopen%3Dbot/);
	expect(errors).toEqual([]);
});

test('notes stay in the browser across a reload, and Reset demo brings the sample back', async ({ page }) => {
	await page.goto('/showcases/desk');
	const source = page.getByRole('textbox', { name: 'Notes source' });
	await source.fill('# My own note');
	await expect(page.getByTestId('guest-notes')).toContainText('My own note');
	await page.waitForTimeout(600);
	await page.reload();
	await expect(page.getByRole('textbox', { name: 'Notes source' })).toHaveValue('# My own note');
	await page.getByRole('button', { name: 'Reset demo' }).click();
	await expect(page.getByRole('textbox', { name: 'Notes source' })).toHaveValue(/# Release notes/);
	const kept = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('desk-guest:notes')));
	expect(kept).toEqual([]);
});

test('a workflow layout rearranges the panels and Add panel opens a panel', async ({ page }) => {
	await page.goto('/showcases/desk');
	await page.getByRole('button', { name: 'Data analysis' }).click();
	await expect(page.getByRole('button', { name: 'Data analysis' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByTestId('guest-sheet')).toBeVisible();
	await page.getByRole('group', { name: 'Add panel' }).getByRole('button', { name: 'Notes' }).click();
	await expect(page.getByTestId('guest-notes')).toBeVisible();
});

test('the Desk keeps no server state for a visitor', async ({ page }) => {
	const desk: string[] = [];
	page.on('request', (request) => {
		if (new URL(request.url()).pathname.startsWith('/api/desk')) desk.push(request.url());
	});
	await page.goto('/showcases/desk');
	await expect(page.getByTestId('guest-desk')).toBeVisible();
	await page.getByRole('textbox', { name: 'Notes source' }).fill('local only');
	await page.waitForTimeout(600);
	expect(desk).toEqual([]);
});
