import { expect, type Page, test } from '@playwright/test';
import type { SupplyEvent } from '../../src/lib/desk/supply-log.ts';

const VARIANTS = ['eager', 'adaptive'] as const;

function supplyLog(page: Page): Promise<SupplyEvent[]> {
	return page.evaluate(() => {
		const log = (globalThis as unknown as { __afsSupplyLog?: { snapshot(): SupplyEvent[] } }).__afsSupplyLog;
		return log ? log.snapshot() : [];
	});
}

async function shellReady(page: Page, variant: string) {
	await page.goto(`/showcases/supply/desk/${variant}`);
	await expect
		.poll(async () => (await supplyLog(page)).some((e) => e.unit.id === 'catalog' && e.type === 'mounted'))
		.toBe(true);
}

const barButton = (page: Page, label: string) =>
	page.getByRole('toolbar', { name: /activity bar/i }).getByRole('button', { name: label, exact: true });

const summaryCommand = (page: Page) =>
	page.getByRole('toolbar', { name: 'Budget sheet commands' }).getByRole('button', { name: 'Column summary' });

const cell = (page: Page, row: number, column: number) =>
	page
		.getByTestId('supply-sheet')
		.locator('tbody tr')
		.nth(row)
		.locator('td')
		.nth(column + 1);

async function watchLoadingStates(page: Page) {
	await page.evaluate(() => {
		const seen: string[] = [];
		(globalThis as unknown as { __loadingStates: string[] }).__loadingStates = seen;
		new MutationObserver((changes) => {
			for (const node of changes.flatMap((change) => [...change.addedNodes])) {
				const loading = /Loading [^…]+…/.exec(node.textContent ?? '');
				if (loading) seen.push(loading[0]);
			}
		}).observe(document.body, { childList: true, subtree: true });
	});
}

const loadingStates = (page: Page) =>
	page.evaluate(() => (globalThis as unknown as { __loadingStates: string[] }).__loadingStates);

function openWorkOf(log: SupplyEvent[]) {
	const open = new Map<string, number>();
	for (const event of log) {
		if (event.type === 'work-started') open.set(event.unit.id, (open.get(event.unit.id) ?? 0) + 1);
		if (event.type === 'work-stopped') open.set(event.unit.id, (open.get(event.unit.id) ?? 0) - 1);
	}
	return open;
}

test.describe('Repeated activation of loaded code', () => {
	for (const variant of VARIANTS) {
		test(`${variant}: reopening a panel and its tool shows no loading state and keeps the edit`, async ({ page }) => {
			await shellReady(page, variant);
			await barButton(page, 'Budget sheet').click();
			await summaryCommand(page).click();
			await expect(page.getByTestId('column-summary')).toBeVisible();
			await cell(page, 1, 1).dblclick();
			await page.keyboard.press('ControlOrMeta+A');
			await page.keyboard.type('5');
			await page.keyboard.press('Enter');
			await expect(cell(page, 1, 1)).toHaveText('5');

			await watchLoadingStates(page);
			await page.getByRole('button', { name: 'Close Budget sheet' }).click();
			await expect(page.getByTestId('supply-sheet')).toHaveCount(0);
			await barButton(page, 'Budget sheet').click();
			await expect(cell(page, 1, 1)).toHaveText('5');
			await summaryCommand(page).click();
			await expect(page.getByTestId('column-summary')).toBeVisible();
			expect(await loadingStates(page)).toEqual([]);
		});

		test(`${variant}: ten quick closes and reopens leave one live panel and no work behind`, async ({ page }) => {
			const errors: string[] = [];
			page.on('pageerror', (error) => errors.push(error.message));
			await shellReady(page, variant);
			await barButton(page, 'Budget sheet').click();
			await expect(page.getByTestId('supply-sheet')).toBeVisible();
			const heldOnce = [...openWorkOf(await supplyLog(page)).entries()].filter(([id]) => id.startsWith('panel:sheet:'));
			await page.evaluate(async () => {
				const press = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();
				const step = () => new Promise((done) => setTimeout(done));
				for (let turn = 0; turn < 10; turn += 1) {
					press('[role="button"][aria-label="Close Budget sheet"]');
					await step();
					press('[aria-label="Activity bar"] button[aria-label="Budget sheet"]');
					await step();
				}
			});
			await expect(page.getByTestId('supply-sheet')).toHaveCount(1);
			await page.waitForTimeout(300);
			const log = await supplyLog(page);
			const count = (type: SupplyEvent['type']) =>
				log.filter((e) => e.unit.id.startsWith('panel:sheet:') && e.type === type).length;
			expect(count('mounted')).toBe(11);
			expect(count('disposed')).toBe(10);
			expect(log.filter((e) => e.type === 'disposed').map((e) => e.detail.openWork)).toEqual(Array(10).fill(0));
			const live = [...openWorkOf(log).entries()].filter(([id, open]) => id.startsWith('panel:sheet:') && open > 0);
			expect(live.map(([, open]) => open)).toEqual(heldOnce.map(([, open]) => open));
			expect(errors).toEqual([]);
		});
	}

	test('adaptive: a panel closed before its code arrives opens at once afterwards', async ({ page }) => {
		await shellReady(page, 'adaptive');
		let release = () => {};
		const held = new Promise<void>((done) => {
			release = done;
		});
		await page.route(
			(url) => url.pathname.endsWith('.js'),
			async (route) => {
				await held;
				await route.fallback();
			},
		);
		await barButton(page, 'Budget sheet').click();
		await expect(page.getByText('Loading Budget sheet…')).toBeVisible();
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		release();
		await expect
			.poll(async () =>
				(await supplyLog(page)).some((e) => e.unit.id === 'code:sheet-panel' && e.type === 'code-settled'),
			)
			.toBe(true);
		expect((await supplyLog(page)).some((e) => e.unit.id.startsWith('panel:sheet:') && e.type === 'mounted')).toBe(
			false,
		);
		await watchLoadingStates(page);
		await barButton(page, 'Budget sheet').click();
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		expect(await loadingStates(page)).toEqual([]);
	});
});
