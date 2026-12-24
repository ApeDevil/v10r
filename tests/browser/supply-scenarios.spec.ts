import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import type { SupplyEvent } from '../../src/lib/desk/supply-log.ts';

const VARIANTS = ['eager', 'adaptive'] as const;
type Variant = (typeof VARIANTS)[number];
const PREFIX = 'afs-playground:';
const UNSTABLE_DETAIL = ['bytes', 'cache', 'files', 'fromWire', 'headerOnly', 'msSinceRequested'];

function supplyLog(page: Page): Promise<SupplyEvent[]> {
	return page.evaluate(() => {
		const log = (globalThis as unknown as { __afsSupplyLog?: { snapshot(): SupplyEvent[] } }).__afsSupplyLog;
		return log ? (log.snapshot() as SupplyEvent[]) : [];
	});
}

async function waitForShell(page: Page) {
	await expect
		.poll(async () => (await supplyLog(page)).some((e) => e.unit.id === 'catalog' && e.type === 'mounted'))
		.toBe(true);
}

async function shellReady(page: Page, variant: Variant) {
	await page.goto(`/showcases/supply/desk/${variant}`);
	await waitForShell(page);
}

const bar = (page: Page) => page.getByRole('toolbar', { name: /activity bar/i });
const scenarios = (page: Page) => page.getByRole('group', { name: 'Cache scenarios' });
const inspector = (page: Page) => page.locator('[data-supply-step]');
const card = (page: Page, place: string, item: string) =>
	page.locator(`[data-place="${place}"] [data-supply-card$="${item}"]`);

async function openPanel(page: Page, label: 'Budget sheet' | 'Notes') {
	await bar(page).getByRole('button', { name: label, exact: true }).click();
}

function sheetCell(page: Page, row: number, col: number) {
	return page
		.getByTestId('supply-sheet')
		.locator('tbody tr')
		.nth(row)
		.locator('td')
		.nth(col + 1);
}

async function editCell(page: Page, row: number, col: number, value: string) {
	const saved = (await savedEdits(page)).length;
	await sheetCell(page, row, col).dblclick();
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.type(value);
	await page.keyboard.press('Enter');
	await expect.poll(async () => (await savedEdits(page)).length).toBeGreaterThan(saved);
}

async function savedEdits(page: Page) {
	return (await supplyLog(page)).filter(
		(e) => e.type === 'data-settled' && e.detail.store === 'local-storage' && e.detail.edit === 'saved',
	);
}

async function showInspector(page: Page) {
	await page.getByRole('button', { name: 'Show supply inspector' }).click();
	await expect(inspector(page)).toBeVisible();
}

function settle(log: SupplyEvent[], code: string) {
	const found = log.filter((e) => e.type === 'code-settled' && e.unit.id === code).at(-1);
	if (!found) throw new Error(`no settle for ${code}`);
	return found.detail as {
		outcome: string;
		cache: string;
		bytes: { transfer: number; encoded: number } | null;
		fromWire?: number;
	};
}

async function withoutServiceWorker(
	browser: import('@playwright/test').Browser,
	run: (page: Page, context: BrowserContext) => Promise<void>,
) {
	const context = await browser.newContext({ serviceWorkers: 'block' });
	try {
		await run(await context.newPage(), context);
	} finally {
		await context.close();
	}
}

test.describe('Desk supply scenarios', () => {
	for (const variant of VARIANTS) {
		test(`${variant}: the supply log is the same with the inspector mounted and unmounted`, async ({ browser }) => {
			const logs: string[][] = [];
			for (const mounted of [false, true]) {
				await withoutServiceWorker(browser, async (page) => {
					await shellReady(page, variant);
					if (mounted) await showInspector(page);
					await openPanel(page, 'Budget sheet');
					await expect(page.getByTestId('supply-sheet')).toBeVisible();
					await editCell(page, 1, 1, '4');
					await page
						.getByRole('toolbar', { name: 'Budget sheet commands' })
						.getByRole('button', { name: 'Column summary' })
						.click();
					await expect(page.getByTestId('column-summary')).toBeVisible();
					await page.getByRole('button', { name: 'Close Budget sheet' }).click();
					await expect
						.poll(async () =>
							(await supplyLog(page)).some((e) => e.type === 'disposed' && e.unit.id.startsWith('panel:sheet:')),
						)
						.toBe(true);
					if (mounted) await expect(inspector(page)).toHaveAttribute('data-supply-step', /^S[4-9]/);
					logs.push(
						(await supplyLog(page)).map((e) => {
							const detail = Object.fromEntries(Object.entries(e.detail).filter(([k]) => !UNSTABLE_DETAIL.includes(k)));
							return JSON.stringify([e.seq, e.unit.id, e.type, e.evidence, detail]).replace(/-\d{10,}/g, '-instance');
						}),
					);
				});
			}
			expect(logs[1]).toEqual(logs[0]);
		});
	}

	test('adaptive: a warm reload reuses code, reads the edit back and shows the page as the network answered it', async ({
		browser,
	}) => {
		await withoutServiceWorker(browser, async (page) => {
			await shellReady(page, 'adaptive');
			await openPanel(page, 'Budget sheet');
			await editCell(page, 1, 1, '7');
			await showInspector(page);
			const cold = await supplyLog(page);
			expect(settle(cold, 'code:shell').bytes?.transfer).toBeGreaterThan(0);
			expect(settle(cold, 'code:sheet-panel').bytes?.transfer).toBeGreaterThan(0);

			const answered = page.waitForResponse((r) => r.request().isNavigationRequest());
			await scenarios(page).getByRole('button', { name: 'Reload page' }).click();
			const revalidated = 'etag' in (await answered).headers();
			await waitForShell(page);
			await expect(inspector(page)).toBeVisible();
			await expect(page.getByRole('toolbar', { name: 'Step' })).toContainText('Reload');
			await expect(card(page, 'network', 'code:page-html')).toHaveAttribute(
				'data-state',
				revalidated ? 'revalidation' : 'transfer',
			);
			await expect(card(page, 'network', 'code:shell')).toHaveAttribute('data-state', 'reuse');
			await expect(card(page, 'storage', 'data:sheet-edit')).toHaveAttribute('data-state', 'stored');

			await openPanel(page, 'Budget sheet');
			await expect(sheetCell(page, 1, 1)).toHaveText('7');
			const warm = await supplyLog(page);
			expect(warm[0].session).not.toBe(cold[0].session);
			expect(settle(warm, 'code:shell')).toMatchObject({ outcome: 'ok', fromWire: 0 });
			expect(settle(warm, 'code:sheet-panel').bytes?.transfer).toBe(0);
			expect(warm.filter((e) => e.detail.edit === 'restored').map((e) => e.detail.store)).toEqual([
				'local-storage',
				'memory',
			]);
			const html = settle(warm, 'code:page-html').bytes;
			if (revalidated) expect(html?.transfer).toBeLessThan(html?.encoded ?? 0);
			else expect(html?.transfer).toBeGreaterThan(html?.encoded ?? 0);

			await expect(page.getByRole('toolbar', { name: 'Step' })).toContainText('Open Budget sheet');
			await expect(card(page, 'network', 'code:sheet-panel')).toHaveAttribute('data-state', 'reuse');
			await expect(card(page, 'storage', 'data:sheet-edit')).toHaveAttribute('data-state', /stored|reuse/);
			await expect(card(page, 'runtime', 'data:sheet-edit')).toHaveAttribute('data-state', 'active');
			await expect(page.locator('[data-supply-violations]')).toHaveAttribute('data-supply-violations', '0');

			await page.getByRole('button', { name: 'Previous step' }).focus();
			await page.keyboard.press('Home');
			await expect(card(page, 'network', 'code:shell')).toHaveAttribute('data-state', 'transfer');
		});
	});

	test('adaptive: reopening in the same page shows reuse without an arrow', async ({ page }) => {
		await shellReady(page, 'adaptive');
		await showInspector(page);
		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		await expect(page.getByRole('toolbar', { name: 'Step' })).toContainText('Close Budget sheet');
		await expect(card(page, 'runtime', 'code:sheet-panel')).toHaveAttribute('data-state', 'retained');
		await openPanel(page, 'Budget sheet');
		await expect(page.getByRole('toolbar', { name: 'Step' })).toContainText('Reopen Budget sheet');
		const reused = card(page, 'network', 'code:sheet-panel');
		await expect(reused).toHaveAttribute('data-state', 'reuse');
		await expect(reused.locator('.arrow')).toHaveCount(0);
		await expect(page.locator('[data-supply-summary]')).toContainText('Nothing transferred');
	});

	test('adaptive: Reset demo data removes the saved edits and nothing else', async ({ browser }) => {
		await withoutServiceWorker(browser, async (page) => {
			await page.goto('/showcases');
			await page.evaluate(async () => {
				localStorage.setItem('unrelated-site-key', 'kept');
				sessionStorage.setItem('unrelated-tab-key', 'kept');
				await (await caches.open('unrelated-cache')).put('/kept', new Response('kept'));
			});
			await shellReady(page, 'adaptive');
			await openPanel(page, 'Budget sheet');
			await editCell(page, 1, 1, '9');
			await showInspector(page);
			await expect(card(page, 'storage', 'data:sheet-edit')).toBeVisible();
			const before = await page.evaluate(async () => ({
				local: Object.keys(localStorage),
				caches: await caches.keys(),
			}));
			expect(before.local.some((key) => key.startsWith(`${PREFIX}adaptive:sessions`))).toBe(true);

			await scenarios(page).getByRole('button', { name: 'Reset demo data' }).click();
			await expect(page.getByText('Demo data cleared. Code caches untouched.')).toBeVisible();
			await waitForShell(page);

			const after = await page.evaluate(async () => ({
				local: Object.keys(localStorage),
				unrelated: [localStorage.getItem('unrelated-site-key'), sessionStorage.getItem('unrelated-tab-key')],
				caches: await caches.keys(),
				cached: await (await caches.match('/kept'))?.text(),
			}));
			expect(after.unrelated).toEqual(['kept', 'kept']);
			expect(after.local.filter((key) => key.startsWith(`${PREFIX}adaptive:sessions`))).toEqual([]);
			expect(after.local.filter((key) => !key.startsWith(PREFIX)).sort()).toEqual(
				before.local.filter((key) => !key.startsWith(PREFIX)).sort(),
			);
			expect(after.caches).toEqual(before.caches);
			expect(after.cached).toBe('kept');

			const log = await supplyLog(page);
			expect(settle(log, 'code:shell')).toMatchObject({ outcome: 'ok', fromWire: 0 });
			await openPanel(page, 'Budget sheet');
			await expect(sheetCell(page, 1, 1)).toHaveText('0');
			expect((await supplyLog(page)).filter((e) => e.detail.edit === 'restored')).toEqual([]);

			await expect(inspector(page)).toBeVisible();
			await expect(card(page, 'storage', 'data:sheet-edit')).toHaveCount(0);
			await expect(card(page, 'storage', 'code:shell')).toBeVisible();
			await page.getByRole('radio', { name: 'Text view' }).click();
			await page.getByRole('radio', { name: 'All steps' }).click();
			const text = await page.locator('[data-supply-text-view]').innerText();
			expect(text).toMatch(/Browser storage\s+data:sheet-edit\s+data\s+removed/);

			await page.reload();
			await waitForShell(page);
			await expect(page.getByText('Demo data cleared. Code caches untouched.')).toHaveCount(0);
		});
	});

	test('adaptive: simulated offline refuses code the page has not run, keeps the rest working and says simulated', async ({
		page,
	}) => {
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Budget sheet');
		await editCell(page, 1, 1, '6');
		await showInspector(page);

		const scripts: string[] = [];
		page.on('request', (request) => {
			if (request.resourceType() === 'script') scripts.push(request.url());
		});
		const offline = scenarios(page).getByRole('button', { name: /Simulate offline/ });
		await offline.click();
		await expect(offline).toHaveAttribute('aria-pressed', 'true');

		await openPanel(page, 'Notes');
		await expect(page.getByText('Could not load Notes preview')).toBeVisible();
		await expect(page.getByText(/Simulated offline/).first()).toBeVisible();
		expect(scripts).toEqual([]);
		let log = await supplyLog(page);
		const failed = log.filter((e) => e.type === 'failed');
		expect(failed).toHaveLength(1);
		expect(failed[0]).toMatchObject({
			evidence: 'simulated',
			detail: { phase: 'code', retryable: true, online: true },
		});
		expect(log.filter((e) => e.unit.id === 'code:notes-preview' && e.type === 'code-settled')[0].evidence).toBe(
			'simulated',
		);
		await expect(card(page, 'network', 'code:notes-preview')).toHaveAttribute('data-evidence', 'simulated');
		await expect(card(page, 'network', 'code:notes-preview')).toHaveAttribute('data-state', 'failed');
		await expect(page.getByRole('textbox', { name: 'Notes source' })).toBeEditable();

		await page.getByRole('tab', { name: 'Budget sheet' }).click();
		await editCell(page, 2, 1, '8');
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		await openPanel(page, 'Budget sheet');
		await expect(sheetCell(page, 2, 1)).toHaveText('8');

		await offline.click();
		await expect(offline).toHaveAttribute('aria-pressed', 'false');
		await page.getByRole('tab', { name: 'Notes' }).click();
		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		await expect(page.getByRole('region', { name: 'Notes preview' }).getByRole('heading')).toBeVisible();
		log = await supplyLog(page);
		expect(log.filter((e) => e.unit.id.startsWith('panel:document:') && e.type === 'mounted')).toHaveLength(1);
		expect(settle(log, 'code:notes-preview')).toMatchObject({ outcome: 'ok', cache: 'network' });
		expect(log.filter((e) => e.type === 'failed')).toHaveLength(1);
	});

	test('eager: simulated offline changes nothing, every unit is already in memory', async ({ page }) => {
		await shellReady(page, 'eager');
		await scenarios(page)
			.getByRole('button', { name: /Simulate offline/ })
			.click();
		await openPanel(page, 'Notes');
		await expect(page.getByTestId('supply-document')).toBeVisible();
		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		expect((await supplyLog(page)).filter((e) => e.type === 'failed')).toEqual([]);
	});

	test('adaptive: with the network off, loaded units reopen, an unloaded one fails in place, and a reload keeps the edit', async ({
		page,
		context,
	}) => {
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Budget sheet');
		await editCell(page, 1, 1, '5');

		await context.setOffline(true);
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		await openPanel(page, 'Budget sheet');
		await expect(sheetCell(page, 1, 1)).toHaveText('5');

		await openPanel(page, 'Notes');
		await expect(page.getByText('Could not load Notes preview')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Reload page' })).toHaveCount(1);
		const failed = (await supplyLog(page)).filter((e) => e.type === 'failed');
		expect(failed).toHaveLength(1);
		expect(failed[0]).toMatchObject({ evidence: 'observed', detail: { phase: 'code', online: false } });

		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		await expect.poll(async () => (await supplyLog(page)).filter((e) => e.type === 'failed').length).toBe(2);
		const reload = page.locator('[data-supply-unit^="panel:document"]').getByRole('button', { name: 'Reload page' });
		await expect(reload).toBeVisible();
		await page.getByRole('tab', { name: 'Budget sheet' }).click();
		await expect(sheetCell(page, 1, 1)).toHaveText('5');

		await context.setOffline(false);
		await page.getByRole('tab', { name: 'Notes' }).click();
		await reload.click();
		await waitForShell(page);
		await openPanel(page, 'Notes');
		await expect(page.getByTestId('supply-document')).toBeVisible();
		await openPanel(page, 'Budget sheet');
		await expect(sheetCell(page, 1, 1)).toHaveText('5');
		expect((await supplyLog(page)).filter((e) => e.type === 'failed')).toEqual([]);
	});
});
