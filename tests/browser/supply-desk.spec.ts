import { expect, type Page, test } from '@playwright/test';
import type { SupplyEvent } from '../../src/lib/desk/supply-log.ts';
import { validateSupplyEvent } from '../../src/lib/desk/supply-log.ts';

const VARIANTS = ['eager', 'adaptive'] as const;
type Variant = (typeof VARIANTS)[number];
const PREFIX = 'afs-playground:';

function supplyLog(page: Page): Promise<SupplyEvent[]> {
	return page.evaluate(() => {
		const log = (globalThis as unknown as { __afsSupplyLog?: { snapshot(): SupplyEvent[] } }).__afsSupplyLog;
		return log ? (log.snapshot() as SupplyEvent[]) : [];
	});
}

async function shellReady(page: Page, variant: Variant) {
	await page.goto(`/showcases/supply/desk/${variant}`);
	await expect
		.poll(async () => (await supplyLog(page)).some((e) => e.unit.id === 'catalog' && e.type === 'mounted'))
		.toBe(true);
}

const bar = (page: Page) => page.getByRole('toolbar', { name: /activity bar/i });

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
	await sheetCell(page, row, col).dblclick();
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.type(value);
	await page.keyboard.press('Enter');
}

function eventsOf(log: SupplyEvent[], unitPrefix: string, type: SupplyEvent['type']) {
	return log.filter((e) => e.unit.id.startsWith(unitPrefix) && e.type === type);
}

test.describe('Desk supply playground', () => {
	for (const variant of VARIANTS) {
		test(`${variant}: every event keeps the AFS-01 contract and declares before it requests`, async ({ page }) => {
			await shellReady(page, variant);
			await openPanel(page, 'Budget sheet');
			await expect(page.getByTestId('supply-sheet')).toBeVisible();
			const log = await supplyLog(page);
			expect(log.flatMap((e) => validateSupplyEvent(e).map((p) => `${e.seq} ${e.type}: ${p}`))).toEqual([]);
			expect(log.map((e) => e.seq)).toEqual(log.map((_, i) => i + 1));
			const declared = new Set(eventsOf(log, '', 'declared').map((e) => e.unit.id));
			for (const requested of eventsOf(log, '', 'requested')) {
				expect(declared.has(requested.unit.id.split(':').slice(0, 2).join(':'))).toBe(true);
			}
		});
	}

	test('adaptive: the first load carries no sheet, tool or preview code, and first use fetches it', async ({
		page,
	}) => {
		const scripts: string[] = [];
		page.on('request', (request) => {
			if (request.resourceType() === 'script') scripts.push(request.url());
		});
		await shellReady(page, 'adaptive');
		await page.waitForTimeout(500);
		const startup = new Set(scripts);
		let log = await supplyLog(page);
		expect(eventsOf(log, 'code:', 'code-settled').map((e) => e.unit.id)).toEqual(['code:page-html', 'code:shell']);

		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		log = await supplyLog(page);
		const sheetCode = eventsOf(log, 'code:sheet-panel', 'code-settled');
		expect(sheetCode).toHaveLength(1);
		expect(sheetCode[0].detail).toMatchObject({ outcome: 'ok', cache: 'network' });
		const fetchedOnUse = scripts.filter((url) => !startup.has(url));
		expect(fetchedOnUse.length).toBeGreaterThan(0);

		await page
			.getByRole('toolbar', { name: 'Budget sheet commands' })
			.getByRole('button', { name: 'Column summary' })
			.click();
		await expect(page.getByTestId('column-summary')).toBeVisible();
		log = await supplyLog(page);
		expect(eventsOf(log, 'code:column-summary-tool', 'code-settled')[0].detail).toMatchObject({
			outcome: 'ok',
			cache: 'network',
		});
		expect(eventsOf(log, 'code:document-panel', 'code-settled')).toEqual([]);
	});

	test('eager: panel and tool code is already in memory on first use', async ({ page }) => {
		await shellReady(page, 'eager');
		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		const log = await supplyLog(page);
		expect(eventsOf(log, 'code:sheet-panel', 'code-settled')[0].detail).toMatchObject({ cache: 'memory', bytes: null });
	});

	test('adaptive: the nested tool is discoverable before its code arrives', async ({ page }) => {
		await shellReady(page, 'adaptive');
		await expect(bar(page).getByRole('button', { name: 'Budget sheet', exact: true })).toBeVisible();
		await expect(bar(page).getByRole('button', { name: 'Notes', exact: true })).toBeVisible();
		await openPanel(page, 'Budget sheet');
		await expect(
			page.getByRole('toolbar', { name: 'Budget sheet commands' }).getByRole('button', { name: 'Column summary' }),
		).toBeVisible();
		const log = await supplyLog(page);
		expect(log.some((e) => e.unit.id === 'tool:column-summary' && e.type === 'declared')).toBe(true);
		expect(eventsOf(log, 'code:column-summary-tool', 'code-started')).toEqual([]);
	});

	test('adaptive: Notes takes a draft while its preview is still on the way, and the preview shows that draft', async ({
		page,
	}) => {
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
		await openPanel(page, 'Notes');
		const source = page.getByRole('textbox', { name: 'Notes source' });
		const preview = page.getByRole('region', { name: 'Notes preview' });
		await expect(preview.getByText('Loading Notes preview…')).toBeVisible();
		await source.focus();
		await source.fill('# Early draft');
		release();
		await expect(preview.getByRole('heading', { name: 'Early draft' })).toBeVisible();
		await expect(source).toBeFocused();
		await expect(source).toHaveValue('# Early draft');
		expect(eventsOf(await supplyLog(page), 'code:notes-preview', 'code-settled')[0].detail).toMatchObject({
			outcome: 'ok',
			cache: 'network',
		});
	});

	test('adaptive: a failed panel load shows an error and Retry opens it without a reload', async ({ page }) => {
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Notes');
		await page.getByRole('textbox', { name: 'Notes source' }).fill('# Kept draft');
		await expect(page.getByRole('heading', { name: 'Kept draft' })).toBeVisible();

		let offline = true;
		await page.route(
			(url) => url.pathname.endsWith('.js'),
			(route) => (offline ? route.abort() : route.fallback()),
		);
		await openPanel(page, 'Budget sheet');
		await expect(page.getByText('Could not load Budget sheet')).toBeVisible();
		offline = false;
		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		await expect(page.getByTestId('supply-sheet')).toBeVisible();

		const log = await supplyLog(page);
		const sheet = log.filter((e) => e.unit.id.startsWith('panel:sheet:'));
		expect(sheet.map((e) => e.type)).toEqual(expect.arrayContaining(['failed', 'retried', 'mounted']));
		expect(sheet.filter((e) => e.type === 'mounted')).toHaveLength(1);
		await page.getByRole('tab', { name: 'Notes' }).click();
		await expect(page.getByRole('textbox', { name: 'Notes source' })).toHaveValue('# Kept draft');
	});

	test('adaptive: a failed Notes preview keeps the draft writable, and Retry shows it', async ({ page }) => {
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Budget sheet');
		await editCell(page, 1, 1, '7');

		let offline = true;
		await page.route(
			(url) => url.pathname.endsWith('.js'),
			(route) => (offline ? route.abort() : route.fallback()),
		);
		await openPanel(page, 'Notes');
		await expect(page.getByText('Could not load Notes preview')).toBeVisible();
		const source = page.getByRole('textbox', { name: 'Notes source' });
		await source.fill('# Written without a preview');
		offline = false;
		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Written without a preview' })).toBeVisible();
		await expect(source).toHaveValue('# Written without a preview');

		const log = await supplyLog(page);
		expect(eventsOf(log, 'panel:document:', 'failed')).toEqual([]);
		expect(eventsOf(log, 'panel:document:', 'mounted')).toHaveLength(1);
		expect(eventsOf(log, 'code:notes-preview', 'failed')).toHaveLength(1);
		expect(eventsOf(log, 'code:notes-preview', 'retried')).toHaveLength(1);
		await page.getByRole('tab', { name: 'Budget sheet' }).click();
		await expect(sheetCell(page, 1, 1)).toHaveText('7');
	});

	for (const variant of VARIANTS) {
		test(`${variant}: edits survive switching and closing; closing stops the panel's work`, async ({ page }) => {
			await shellReady(page, variant);
			await openPanel(page, 'Budget sheet');
			await editCell(page, 1, 1, '5');
			await page
				.getByRole('toolbar', { name: 'Budget sheet commands' })
				.getByRole('button', { name: 'Column summary' })
				.click();
			await page.getByTestId('column-summary').getByRole('button', { name: 'Insert summary' }).click();
			await expect(sheetCell(page, 5, 1)).toHaveText('67');

			await openPanel(page, 'Notes');
			const source = page.getByRole('textbox', { name: 'Notes source' });
			await source.fill('# Edited notes');
			await expect(
				page.getByRole('region', { name: 'Notes preview' }).getByRole('heading', { name: 'Edited notes' }),
			).toBeVisible();

			await page.getByRole('tab', { name: 'Budget sheet' }).click();
			await expect(sheetCell(page, 1, 1)).toHaveText('5');

			await page.getByRole('button', { name: 'Close Budget sheet' }).click();
			await expect(page.getByTestId('supply-sheet')).toHaveCount(0);
			await page.waitForTimeout(300);
			let log = await supplyLog(page);
			const disposed = log.filter((e) => e.unit.id.startsWith('panel:sheet:') && e.type === 'disposed');
			expect(disposed.at(-1)?.detail.openWork).toBe(0);
			const closedAt = disposed.at(-1)?.seq ?? 0;
			const sheetUnit = disposed.at(-1)?.unit.id;
			await page.waitForTimeout(1000);
			log = await supplyLog(page);
			expect(log.filter((e) => e.seq > closedAt && e.unit.id === sheetUnit && e.type === 'work-started')).toEqual([]);
			const started = log.filter((e) => e.unit.id === sheetUnit && e.type === 'work-started').length;
			const stopped = log.filter((e) => e.unit.id === sheetUnit && e.type === 'work-stopped').length;
			expect(stopped).toBe(started);

			await openPanel(page, 'Budget sheet');
			await expect(sheetCell(page, 1, 1)).toHaveText('5');
			await expect(sheetCell(page, 5, 1)).toHaveText('67');
			await page.getByRole('tab', { name: 'Notes' }).click();
			await expect(page.getByRole('textbox', { name: 'Notes source' })).toHaveValue('# Edited notes');
		});
	}

	test('adaptive: reopening loads no code from the network again', async ({ page }) => {
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		await openPanel(page, 'Budget sheet');
		await expect(page.getByTestId('supply-sheet')).toBeVisible();
		const settles = eventsOf(await supplyLog(page), 'code:sheet-panel', 'code-settled');
		expect(settles).toHaveLength(2);
		expect(settles[1].detail).toMatchObject({ cache: 'memory', bytes: null });
		expect((await supplyLog(page)).some((e) => e.type === 'retained' && e.unit.id === 'code:sheet-panel')).toBe(true);
	});

	test('the playground writes and clears only its own storage keys', async ({ page }) => {
		await page.goto('/showcases');
		await page.waitForTimeout(1500);
		await page.evaluate(() => localStorage.setItem('unrelated-site-key', 'kept'));
		const before = await page.evaluate(() => ({ ...localStorage }));
		await shellReady(page, 'adaptive');
		await openPanel(page, 'Budget sheet');
		await editCell(page, 1, 1, '9');
		await page.waitForTimeout(800);
		const after = await page.evaluate(() => Object.keys(localStorage));
		const added = after.filter((key) => !(key in before) && key !== 'unrelated-site-key');
		expect(added.length).toBeGreaterThan(0);
		expect(added.filter((key) => !key.startsWith(PREFIX))).toEqual([]);

		await page.getByRole('button', { name: 'Reset demo data' }).click();
		await page.waitForLoadState('load');
		const reset = await page.evaluate(() => Object.keys(localStorage));
		expect(reset).toContain('unrelated-site-key');
		expect(reset.filter((key) => key.startsWith(`${PREFIX}adaptive:sessions`))).toEqual([]);
	});

	test('eager and adaptive end the same task in the same state', async ({ browser }) => {
		const digests: string[] = [];
		for (const variant of VARIANTS) {
			const context = await browser.newContext();
			const page = await context.newPage();
			await shellReady(page, variant);
			await openPanel(page, 'Budget sheet');
			await editCell(page, 1, 1, '3');
			await page
				.getByRole('toolbar', { name: 'Budget sheet commands' })
				.getByRole('button', { name: 'Column summary' })
				.click();
			await page.getByTestId('column-summary').getByRole('button', { name: 'Insert summary' }).click();
			await expect(page.getByTestId('column-summary').getByRole('status')).toBeVisible();
			await openPanel(page, 'Notes');
			await page.getByRole('textbox', { name: 'Notes source' }).fill('Same');
			await page.getByRole('tab', { name: 'Budget sheet' }).click();
			const cells = await page.getByTestId('supply-sheet').locator('tbody td').allInnerTexts();
			digests.push(JSON.stringify(cells));
			await context.close();
		}
		expect(digests[0]).toBe(digests[1]);
	});
});
