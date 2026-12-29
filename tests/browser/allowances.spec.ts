import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

const demo = (page: Page) => page.getByTestId('allowances-demo');
const button = (page: Page, name: string) => demo(page).getByRole('button', { name });
const allowance = (page: Page, resource: string) => demo(page).locator(`[data-resource="${resource}"]`);

test.beforeEach(async ({ page }) => {
	await page.goto('/showcases/allowances');
	await expect(demo(page).locator('[data-resource]')).toHaveCount(4);
});

function watchRequests(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));
	return () => requests.filter((request) => !request.startsWith('GET ') || /\/api\//.test(request));
}

test('marks every allowance as an example, and nothing is used yet', async ({ page }) => {
	for (const shown of await demo(page).locator('[data-resource]').all()) await expect(shown).toContainText('Example');
	await expect(allowance(page, 'storage-bytes')).toContainText('0 bytes of 50 MB used, 50 MB left');
	await expect(demo(page).getByRole('radio', { name: 'Only on this device' })).toBeChecked();
});

test('copies the sample project only after showing what goes, and counts it', async ({ page }) => {
	const offending = watchRequests(page);
	const copyToService = async () => {
		await button(page, 'Copy a project to another place').click();
		const toService = demo(page).getByRole('radio', { name: 'To the example service' });
		if (await toService.isVisible()) await toService.click();
		await button(page, 'See what will be copied').click();
	};
	await copyToService();
	await expect(page.getByTestId('transfer-disclosure')).toContainText('Documents: 3. Other files: 0.');
	await expect(demo(page)).toContainText('Nothing leaves your device');
	await button(page, 'Cancel').click();
	await button(page, 'Back').click();
	await expect(allowance(page, 'storage-bytes')).toContainText('0 bytes of 50 MB used');

	await copyToService();
	await button(page, 'Copy now').click();
	await expect(demo(page)).toContainText('Copied and compared.');
	await button(page, 'Done').click();
	await expect(allowance(page, 'storage-bytes')).not.toContainText('0 bytes of 50 MB used');
	expect(offending()).toEqual([]);
});

test('runs nothing on the service until it is allowed, and then asks each time', async ({ page }) => {
	const offending = watchRequests(page);
	const result = page.getByTestId('search-result');
	const sent = allowance(page, 'transfer-bytes');
	const find = async () => {
		await demo(page).getByRole('textbox', { name: 'Words' }).fill('train');
		await demo(page).getByRole('textbox', { name: 'Words' }).press('Enter');
	};
	const service = demo(page).getByRole('radio', { name: 'Example service' });
	await expect(service).toHaveCount(0);
	await find();
	await expect(result).toContainText('Documents found:');
	await expect(sent).toContainText('0 bytes of');

	await demo(page).getByRole('radio', { name: 'Ask me each time about a service' }).click();
	await service.click();
	await find();
	const consent = page.getByTestId('remote-consent');
	await expect(consent).toBeFocused();
	await consent.getByRole('button', { name: 'Do not send' }).click();
	await expect(result).toContainText('Nothing was sent');
	await expect(sent).toContainText('0 bytes of');

	await find();
	await consent.getByRole('button', { name: 'Send and search' }).click();
	await expect(result).toContainText('Documents found:');
	await expect(sent).not.toContainText('0 bytes of');
	expect(offending()).toEqual([]);

	await demo(page).getByRole('radio', { name: 'Only on this device' }).click();
	await expect(service).toHaveCount(0);
});
