import { expect, type Locator, type Page, test } from '@playwright/test';

const ROW = 32;

async function openList(page: Page): Promise<Locator> {
	await page.addInitScript(() => {
		const slice = Array.prototype.slice;
		const counter = window as unknown as { listSlices: number };
		counter.listSlices = 0;
		Array.prototype.slice = function (this: unknown[], ...range) {
			if (this.length === 10_000) counter.listSlices++;
			return slice.apply(this, range);
		};
	});
	await page.goto('/showcases/velocity/interaction', { waitUntil: 'load' });
	const list = page.locator('.demo-list');
	await list.scrollIntoViewIfNeeded();
	await expect(list.getByRole('option').first()).toBeVisible();
	return list;
}

const slices = (page: Page) => page.evaluate(() => (window as unknown as { listSlices: number }).listSlices);

const scrollBy = (list: Locator, pixels: number, frames: number) =>
	list.evaluate(
		async (element, [distance, count]) => {
			for (let at = 0; at < count; at++) {
				element.scrollTop += distance;
				await new Promise(requestAnimationFrame);
				await new Promise(requestAnimationFrame);
			}
		},
		[pixels, frames],
	);

async function active(list: Locator) {
	return list.evaluate((element) => {
		const row = document.getElementById(element.getAttribute('aria-activedescendant') ?? '');
		const box = row?.getBoundingClientRect();
		const view = element.getBoundingClientRect();
		return {
			position: Number(row?.getAttribute('aria-posinset')),
			size: Number(row?.getAttribute('aria-setsize')),
			selected: row?.getAttribute('aria-selected'),
			selectedRows: element.querySelectorAll('[aria-selected=true]').length,
			inView: !!box && box.top >= view.top - 1 && box.bottom <= view.bottom + 1,
			focused: document.activeElement === element,
		};
	});
}

test('scrolling inside one row leaves the rendered rows alone', async ({ page }) => {
	const list = await openList(page);
	await scrollBy(list, ROW * 100 + 1, 1);
	const before = await slices(page);
	expect(before).toBeGreaterThan(0);

	await scrollBy(list, 1, ROW - 4);
	expect(await slices(page)).toBe(before);

	await scrollBy(list, ROW, 1);
	expect(await slices(page)).toBe(before + 1);
});

test('the keyboard moves one active row that stays named, selected and in view', async ({ page }) => {
	const list = await openList(page);
	await list.focus();
	for (const [key, position] of [
		['ArrowDown', 2],
		['PageDown', 10],
		['End', 10_000],
		['ArrowUp', 9_999],
		['Home', 1],
	] as const) {
		await page.keyboard.press(key);
		await expect
			.poll(() => active(list), { message: key })
			.toEqual({ position, size: 10_000, selected: 'true', selectedRows: 1, inView: true, focused: true });
	}
});

test('assistive technology reads the whole length of the list and its active row', async ({ page }) => {
	const list = await openList(page);
	await list.focus();
	await page.keyboard.press('End');
	await expect.poll(async () => (await active(list)).position).toBe(10_000);

	const cdp = await page.context().newCDPSession(page);
	const { nodes } = await cdp.send('Accessibility.getFullAXTree');
	const focused = nodes.find(
		(node) => node.role?.value === 'listbox' && node.properties?.some(({ name }) => name === 'activedescendant'),
	);
	const named = focused?.properties?.find(({ name }) => name === 'activedescendant')?.value.relatedNodes?.[0];
	const row = nodes.find((node) => node.backendDOMNodeId === named?.backendDOMNodeId);
	expect(row?.role?.value).toBe('option');
	expect(row?.name?.value).toContain('#10000');
});

test('a list that shrinks under a scrolled reader still shows rows', async ({ page }) => {
	const list = await openList(page);
	await list.focus();
	await page.keyboard.press('End');
	await expect.poll(async () => (await active(list)).position).toBe(10_000);

	await page.getByRole('button', { name: '200', exact: true }).click();
	await expect(list.getByRole('option').last()).toHaveAttribute('aria-setsize', '200');
	await expect.poll(async () => (await active(list)).position).toBe(200);
	expect((await active(list)).inView).toBe(true);
});
