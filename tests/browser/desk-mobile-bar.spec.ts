import { expect, type Page, test } from '@playwright/test';
import type { SupplyEvent } from '../../src/lib/desk/supply-log.ts';

const PHONE_UA =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test.use({ viewport: { width: 390, height: 844 }, userAgent: PHONE_UA, hasTouch: true, isMobile: true });

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Desk panels' });
const moreActions = (page: Page) => page.getByRole('button', { name: 'More panel actions' });
const menu = (page: Page) => page.getByRole('menu');
const menuItem = (page: Page, name: string) => menu(page).getByRole('menuitem', { name, exact: true });

let pageErrors: string[] = [];

test.beforeEach(({ page }) => {
	pageErrors = [];
	page.on('pageerror', (error) => pageErrors.push(error.message));
});

test.afterEach(() => {
	expect(pageErrors).toEqual([]);
});

test.describe('Desk supply playground on a phone viewport', () => {
	for (const variant of ['eager', 'adaptive'] as const) {
		test(`${variant}: closing from More panel actions stops the panel's work, and reopening keeps its edits`, async ({
			page,
		}) => {
			const supplyLog = () =>
				page.evaluate(() => {
					const log = (globalThis as unknown as { __afsSupplyLog?: { snapshot(): SupplyEvent[] } }).__afsSupplyLog;
					return log ? log.snapshot() : [];
				});
			const sheet = page.getByTestId('supply-sheet');
			const editedCell = sheet.locator('tbody tr').nth(1).locator('td').nth(2);

			await page.goto(`/showcases/supply/desk/${variant}`);
			await bar(page).getByRole('button', { name: 'Budget sheet', exact: true }).tap();
			await editedCell.dblclick();
			await page.keyboard.press('ControlOrMeta+A');
			await page.keyboard.type('5');
			await page.keyboard.press('Enter');
			await expect(editedCell).toHaveText('5');

			await moreActions(page).tap();
			await expect(menu(page).getByRole('group', { name: 'Open panels' }).getByRole('menuitem')).toHaveText([
				'Budget sheet',
			]);
			await menuItem(page, 'Close current panel').tap();
			await expect(sheet).toHaveCount(0);
			await expect(menu(page)).toHaveCount(0);
			await expect(moreActions(page)).toBeFocused();

			const sheetEvents = async (type: SupplyEvent['type']) =>
				(await supplyLog()).filter((e) => e.unit.id.startsWith('panel:sheet:') && e.type === type);
			await expect.poll(async () => (await sheetEvents('disposed')).length).toBe(1);
			const [disposed] = await sheetEvents('disposed');
			expect(disposed.detail.openWork).toBe(0);
			await page.waitForTimeout(1000);
			const started = await sheetEvents('work-started');
			expect(started.length).toBeGreaterThan(0);
			expect(started.filter((e) => e.seq > disposed.seq)).toEqual([]);
			expect(await sheetEvents('work-stopped')).toHaveLength(started.length);

			await bar(page).getByRole('button', { name: 'Budget sheet', exact: true }).tap();
			await expect(editedCell).toHaveText('5');
			const settles = (await supplyLog()).filter((e) => e.unit.id === 'code:sheet-panel' && e.type === 'code-settled');
			expect(settles).toHaveLength(2);
			expect(settles[1].detail).toMatchObject({ cache: 'memory', bytes: null });
		});
	}
});

test('the Desk dock on a phone viewport: More panel actions lists, shows and closes panels by touch and keyboard', async ({
	page,
}) => {
	const visiblePanel = page.locator('.dock-mobile-panel.active').getByRole('heading', { level: 3 });
	await page.goto('/showcases/ui/dock');
	await expect(moreActions(page)).toBeVisible();
	await moreActions(page).scrollIntoViewIfNeeded();
	await bar(page).getByRole('button', { name: 'Terminal' }).tap();
	await expect(visiblePanel).toHaveText('Terminal');

	await moreActions(page).tap();
	const openPanels = menu(page).getByRole('group', { name: 'Open panels' }).getByRole('menuitem');
	await expect(openPanels.first()).toBeVisible();
	const before = await openPanels.count();
	await menuItem(page, 'Output').tap();
	await expect(visiblePanel).toHaveText('Output');

	await moreActions(page).press('Enter');
	await expect(menu(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu(page)).toHaveCount(0);
	await expect(moreActions(page)).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(openPanels.first()).toBeFocused();
	await page.keyboard.press('End');
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await expect(menuItem(page, 'Close current panel')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(visiblePanel).not.toHaveText('Output');
	await expect(moreActions(page)).toBeFocused();

	await moreActions(page).tap();
	await expect(openPanels).toHaveCount(before - 1);
	await page.keyboard.press('Escape');
	const output = bar(page).getByRole('button', { name: 'Output' });
	await expect(output).toHaveAttribute('aria-pressed', 'false');
	await output.tap();
	await expect(output).toHaveAttribute('aria-pressed', 'true');
	await moreActions(page).tap();
	await expect(openPanels).toHaveCount(before);
});
