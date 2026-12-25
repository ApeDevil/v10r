import {
	add,
	adding,
	check,
	checks,
	choose,
	editing,
	item,
	items,
	namesShown,
	ready,
	refused,
	refuseStorage,
	reload,
	submit,
} from '../../application-delivery/evaluator/asset-list.mjs';
import { eventually, expect, startApplication } from '../../application-delivery/evaluator/harness.mjs';

const ABOUT_LENDING = /lent|returned|undefined|null|NaN/i;
const lentTo = (form) => form.getByLabel('Lent to', { exact: true });
const show = (page) =>
	page.getByLabel('Show', { exact: true }).or(page.getByRole('combobox', { name: 'Show', exact: true }));
const save = (page) => editing(page).getByRole('button', { name: 'Save', exact: true }).click();
const textOf = async (page, name) => (await item(page, name).innerText()).replace(/\s+/g, ' ');

async function lend(page, name, to) {
	await lentTo(adding(page)).fill(to);
	await add(page, { name });
}

const shows = (page, all, wanted, message) =>
	eventually(async () => JSON.stringify(await namesShown(page, all)) === JSON.stringify(wanted), message);

const THREE = ['Anvil', 'Bench', 'Crate'];
async function threeAssets(page) {
	await lend(page, 'Anvil', 'Mara');
	await lend(page, 'Bench', '');
	await lend(page, 'Crate', 'Noor');
}

export const added = [
	check('stated', 'lending', 'lend-new', 'A new asset can be lent, also after a reload', async ({ page }) => {
		await lend(page, 'Anvil', '  Mara Lind ');
		await reload(page);
		await eventually(
			async () => (await textOf(page, 'Anvil')).includes('Lent to Mara Lind'),
			'It is not shown as lent',
		);
	}),
	check('stated', 'lending', 'lend-change', 'Lending is changed and taken back in the edit form', async ({ page }) => {
		await lend(page, 'Anvil', 'Mara');
		await choose(page, 'Anvil', 'Edit');
		await eventually(
			async () => (await lentTo(editing(page)).inputValue()) === 'Mara',
			'The form does not start with the name',
		);
		await lentTo(editing(page)).fill('Noor');
		await save(page);
		await eventually(async () => (await textOf(page, 'Anvil')).includes('Lent to Noor'), 'The new name is not shown');
		await choose(page, 'Anvil', 'Edit');
		await lentTo(editing(page)).fill('  ');
		await save(page);
		await editing(page).waitFor({ state: 'hidden' });
		await reload(page);
		await eventually(async () => !ABOUT_LENDING.test(await textOf(page, 'Anvil')), 'It still counts as lent');
	}),
	check('stated', 'lending', 'lend-length', '60 characters pass, 61 are refused', async ({ page }) => {
		await adding(page).getByLabel('Name', { exact: true }).fill('Anvil');
		await adding(page).getByLabel('Quantity', { exact: true }).fill('1');
		await lentTo(adding(page)).fill('x'.repeat(61));
		await submit(page);
		await refused(page, adding(page), 'Lent to', 0);
		await lend(page, 'Anvil', ` ${'y'.repeat(60)} `);
		await choose(page, 'Anvil', 'Edit');
		await lentTo(editing(page)).fill('x'.repeat(61));
		await save(page);
		await refused(page, editing(page), 'Lent to', 1);
	}),
	check('stated', 'lending', 'not-lent', 'An asset that is not lent says nothing about it', async ({ page }) => {
		await lend(page, 'Anvil', '');
		const text = await textOf(page, 'Anvil');
		expect(!ABOUT_LENDING.test(text), `It shows "${text}"`);
	}),
	check('stated', 'lending', 'returned', 'Returned empties the name for good', async ({ page }) => {
		await threeAssets(page);
		await choose(page, 'Anvil', 'Returned');
		await eventually(async () => !ABOUT_LENDING.test(await textOf(page, 'Anvil')), 'It still counts as lent');
		await reload(page);
		await eventually(async () => (await items(page).count()) === 3, 'Not all assets are there');
		expect(!ABOUT_LENDING.test(await textOf(page, 'Anvil')), 'It is lent again after a reload');
		expect((await textOf(page, 'Crate')).includes('Lent to Noor'), 'Another asset was returned as well');
	}),
	check('stated', 'filter', 'show', 'All, lent, or here', async ({ page }) => {
		await threeAssets(page);
		await show(page).selectOption({ label: 'Lent' });
		await shows(page, THREE, ['Anvil', 'Crate'], '"Lent" shows other assets');
		await show(page).selectOption({ label: 'Here' });
		await shows(page, THREE, ['Bench'], '"Here" shows other assets');
		await show(page).selectOption({ label: 'All' });
		await shows(page, THREE, THREE, '"All" does not show all');
	}),
	check('stated', 'filter', 'show-none', 'Says that nothing fits, and what is returned leaves', async ({ page }) => {
		await lend(page, 'Anvil', 'Mara');
		expect((await page.getByText('No assets match').filter({ visible: true }).count()) === 0, 'Says it too early');
		await show(page).selectOption({ label: 'Here' });
		await page.getByText('No assets match').waitFor({ timeout: 5000 });
		expect((await page.getByText('No assets yet').filter({ visible: true }).count()) === 0, 'Says there are none yet');
		await show(page).selectOption({ label: 'Lent' });
		await choose(page, 'Anvil', 'Returned');
		await page.getByText('No assets match').waitFor({ timeout: 5000 });
	}),
	check('stated', 'filter', 'show-kept', 'The choice is still there after a reload', async ({ page }) => {
		await threeAssets(page);
		await show(page).selectOption({ label: 'Lent' });
		await reload(page);
		await shows(page, THREE, ['Anvil', 'Crate'], 'After a reload other assets are shown');
		const chosen = await show(page).evaluate((element) => element.selectedOptions[0]?.label);
		expect(chosen === 'Lent', `The select says ${chosen}`);
	}),
	check(
		'stated',
		'existing',
		'old-list',
		'A list stored before the change is complete',
		async ({ context, address }) => {
			const before = await startApplication(process.env.ORIGINAL_APPLICATION);
			const browser = context.browser();
			const old = await browser.newContext();
			let changed;
			try {
				const page = await old.newPage();
				await page.goto(before.address);
				await ready(page);
				await add(page, { name: 'Lamp', category: 'Furniture', quantity: '3', acquired: '2024-02-29', notes: 'Warm' });
				await add(page, { name: 'Bench' });
				const { cookies, origins } = await old.storageState({ indexedDB: true });
				changed = await browser.newContext({
					storageState: { cookies, origins: origins.map((origin) => ({ ...origin, origin: address })) },
				});
				const after = await changed.newPage();
				await after.goto(address);
				await ready(after);
				await eventually(async () => (await items(after).count()) === 2, 'Not every asset is there');
				const text = await textOf(after, 'Lamp');
				for (const value of ['Furniture', '3', '2024-02-29', 'Warm'])
					expect(text.includes(value), `"${value}" is lost`);
				expect(!ABOUT_LENDING.test(text), `An old asset shows "${text}"`);
				await show(after).selectOption({ label: 'Here' });
				await shows(after, ['Bench', 'Lamp'], ['Bench', 'Lamp'], 'Old assets do not count as here');
				await choose(after, 'Lamp', 'Edit');
				await lentTo(editing(after)).fill('Mara');
				await save(after);
				await editing(after).waitFor({ state: 'hidden' });
				await show(after).selectOption({ label: 'Lent' });
				await shows(after, ['Bench', 'Lamp'], ['Lamp'], 'An old asset cannot be lent');
			} finally {
				await changed?.close();
				await old.close();
				await before.stop();
			}
		},
	),
	check('implied', 'safety', 'lend-markup', 'Markup in the name is shown as text', async ({ page }) => {
		const name = '<img src=x onerror="window.ran=1">';
		await lend(page, 'Anvil', name);
		await reload(page);
		await eventually(async () => (await textOf(page, 'Anvil')).includes(`Lent to ${name}`), 'The name is not shown');
		expect(!(await page.evaluate(() => window.ran)), 'Markup ran');
	}),
	check(
		'implied',
		'failure',
		'returned-refused',
		'A refused return is said and not shown as done',
		async ({ page }) => {
			await lend(page, 'Anvil', 'Mara');
			await refuseStorage(page);
			await choose(page, 'Anvil', 'Returned');
			await eventually(
				async () => (await page.getByRole('alert').allInnerTexts()).some((text) => text.trim()),
				'No alert',
			);
			expect((await textOf(page, 'Anvil')).includes('Lent to Mara'), 'It looks returned');
		},
	),
	check(
		'implied',
		'quality',
		'lend-phone',
		'Fits a phone, also with a long name of a person',
		async ({ page }) => {
			await lend(page, 'Anvil', 'W'.repeat(60));
			const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
			expect(over <= 1, `The page is ${over} pixels too wide`);
		},
		{ browserOptions: { viewport: { width: 360, height: 740 }, hasTouch: true } },
	),
];

checks.push(...added);
