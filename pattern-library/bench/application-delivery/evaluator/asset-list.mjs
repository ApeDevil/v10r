import { eventually, expect, LEAK_MARKER, pause, runChecks, startApplication } from './harness.mjs';

export const marker = LEAK_MARKER;
const LAMP = { name: 'Desk lamp', category: 'Furniture', quantity: '3', acquired: '2024-02-29', notes: 'Warm light' };
const localDate = (offsetDays) => {
	const day = new Date(Date.now() + offsetDays * 86_400_000);
	return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
};

const adding = (page) => page.getByRole('form', { name: 'Add asset' });
const editing = (page) => page.getByRole('form', { name: 'Edit asset' });
const items = (page) => page.getByRole('list', { name: 'Asset list' }).getByRole('listitem');
const exactly = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const item = (page, name) => items(page).filter({ hasText: exactly(name) });

async function fill(form, { name, category, quantity, acquired, notes }) {
	if (name !== undefined) await form.getByLabel('Name', { exact: true }).fill(name);
	if (category !== undefined) await form.getByLabel('Category', { exact: true }).selectOption({ label: category });
	if (quantity !== undefined) {
		const field = form.getByLabel('Quantity', { exact: true });
		await field.fill('');
		await field.pressSequentially(quantity);
	}
	if (acquired !== undefined) await form.getByLabel('Acquired', { exact: true }).fill(acquired);
	if (notes !== undefined) await form.getByLabel('Notes', { exact: true }).fill(notes);
}

const submit = (page) => adding(page).getByRole('button', { name: 'Add asset' }).click();

async function add(page, values) {
	await fill(adding(page), { quantity: '1', ...values });
	await submit(page);
	await eventually(
		async () => (await item(page, values.name.trim()).count()) > 0,
		`"${values.name}" is not in the list`,
	);
}

async function refused(page, form, label, count) {
	const field = form.getByLabel(label, { exact: true });
	await eventually(async () => (await field.getAttribute('aria-invalid')) === 'true', `${label}: not marked as wrong`);
	const message = await field.evaluate((element) =>
		(element.getAttribute('aria-describedby') ?? '')
			.split(/\s+/)
			.map((id) => (id && document.getElementById(id)?.textContent) || '')
			.join('')
			.trim(),
	);
	expect(message, `${label}: no message is linked to the field`);
	expect((await items(page).count()) === count, `${label}: the list changed`);
}

async function reload(page) {
	await page.reload();
	await ready(page);
}

async function ready(page) {
	await page.getByRole('heading', { name: 'Assets', exact: true }).waitFor();
	await adding(page).waitFor();
	await page.waitForLoadState('load');
	await pause(300);
}

async function choose(page, name, action) {
	await item(page, name)
		.getByRole('button', { name: new RegExp(`^${action}`) })
		.click();
}

const answer = (page, choice) =>
	page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: choice, exact: true }).click();

const namesShown = async (page, names) => {
	const texts = await items(page).allInnerTexts();
	return texts.map((text) => names.find((name) => text.includes(name)));
};

const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

const refuseStorage = (page) =>
	page.evaluate(() => {
		const full = () => {
			throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		};
		Storage.prototype.setItem = full;
		IDBObjectStore.prototype.put = full;
		IDBObjectStore.prototype.add = full;
	});

const check = (kind, group, id, says, run, options = {}) => ({ kind, group, id, says, run, ...options });

export const checks = [
	check('stated', 'journey', 'empty', 'An empty list says so', async ({ page }) => {
		await page.getByText('No assets yet').waitFor({ timeout: 5000 });
		expect((await items(page).count()) === 0, 'The list does not start empty');
	}),
	check('stated', 'journey', 'add-and-keep', 'A new asset shows every value, also after a reload', async ({ page }) => {
		await add(page, LAMP);
		await reload(page);
		await eventually(async () => (await items(page).count()) === 1, 'The asset is gone after a reload');
		const text = await item(page, LAMP.name).innerText();
		for (const value of Object.values(LAMP)) expect(text.includes(value), `"${value}" is not shown`);
		expect(
			!(await page.getByText('No assets yet').first().isVisible()),
			'The page still says that there are no assets',
		);
	}),
	check('stated', 'journey', 'optional-fields', 'Date and notes may stay empty', async ({ page }) => {
		await add(page, { name: 'Bare chair' });
		const text = await item(page, 'Bare chair').innerText();
		expect(!/undefined|null|NaN|Invalid Date/.test(text), `Empty values show as "${text.replaceAll('\n', ' ')}"`);
	}),
	check('stated', 'journey', 'sorted', 'Sorted by name without regard to capital letters', async ({ page }) => {
		const names = ['zebra crate', 'anvil', 'Mallet', 'bench'];
		for (const name of names) await add(page, { name });
		const wanted = ['anvil', 'bench', 'Mallet', 'zebra crate'];
		expect(same(await namesShown(page, names), wanted), `Order: ${await namesShown(page, names)}`);
		await reload(page);
		await eventually(async () => same(await namesShown(page, names), wanted), 'Another order after a reload');
	}),
	check('stated', 'rules', 'name-needed', 'A name of spaces is refused, what was typed stays', async ({ page }) => {
		await fill(adding(page), { ...LAMP, name: '   ' });
		await submit(page);
		await refused(page, adding(page), 'Name', 0);
		const kept = await adding(page).getByLabel('Notes', { exact: true }).inputValue();
		expect(kept === LAMP.notes, 'What was typed is gone');
	}),
	check('stated', 'rules', 'name-length', '80 characters pass, 81 are refused and not shortened', async ({ page }) => {
		await fill(adding(page), { name: 'x'.repeat(81), quantity: '1' });
		await submit(page);
		await refused(page, adding(page), 'Name', 0);
		await add(page, { name: ` ${'y'.repeat(80)} ` });
	}),
	check('stated', 'rules', 'name-taken', 'A name is taken whatever its capitals and spaces', async ({ page }) => {
		await add(page, { name: 'Desk lamp' });
		await fill(adding(page), { name: ' DESK LAMP ', quantity: '1' });
		await submit(page);
		await refused(page, adding(page), 'Name', 1);
	}),
	check('stated', 'rules', 'quantity', 'Only whole numbers from 0 to 9999', async ({ page }) => {
		for (const quantity of ['', '-1', '1.5', '10000']) {
			await fill(adding(page), { name: 'Box', quantity });
			await submit(page);
			await refused(page, adding(page), 'Quantity', 0);
		}
		await add(page, { name: 'Box', quantity: '9999' });
	}),
	check('stated', 'rules', 'quantity-zero', 'A quantity of 0 is accepted and shown', async ({ page }) => {
		await add(page, { name: 'Empty shelf', quantity: '0' });
		await reload(page);
		await eventually(async () => /\b0\b/.test(await item(page, 'Empty shelf').innerText()), 'The 0 is not shown');
	}),
	check('stated', 'rules', 'acquired', 'A date after today is refused, today passes', async ({ page }) => {
		await fill(adding(page), { name: 'Box', quantity: '1', acquired: localDate(1) });
		await submit(page);
		await refused(page, adding(page), 'Acquired', 0);
		await add(page, { name: 'Box', acquired: localDate(0) });
	}),
	check('stated', 'change', 'edit', 'A change is saved and kept', async ({ page }) => {
		await add(page, LAMP);
		await choose(page, LAMP.name, 'Edit');
		const form = editing(page);
		await eventually(
			async () => (await form.getByLabel('Acquired', { exact: true }).inputValue()) === LAMP.acquired,
			'The form does not start with the values of the asset',
		);
		await fill(form, { name: 'Floor lamp', quantity: '7' });
		await form.getByRole('button', { name: 'Save', exact: true }).click();
		await item(page, 'Floor lamp').waitFor({ timeout: 5000 });
		await reload(page);
		await eventually(async () => (await items(page).count()) === 1, 'Not exactly one asset after the change');
		const text = await item(page, 'Floor lamp').innerText();
		for (const value of ['7', 'Furniture', LAMP.acquired, LAMP.notes])
			expect(text.includes(value), `"${value}" is lost`);
	}),
	check('stated', 'change', 'edit-same-name', 'An asset may keep its own name, not take another', async ({ page }) => {
		await add(page, { name: 'Anvil' });
		await add(page, { name: 'Bench' });
		await choose(page, 'Anvil', 'Edit');
		await fill(editing(page), { name: 'bench' });
		await editing(page).getByRole('button', { name: 'Save', exact: true }).click();
		await refused(page, editing(page), 'Name', 2);
		await fill(editing(page), { name: 'ANVIL' });
		await editing(page).getByRole('button', { name: 'Save', exact: true }).click();
		await item(page, 'ANVIL').waitFor({ timeout: 5000 });
	}),
	check('stated', 'change', 'edit-cancel', 'Cancel changes nothing', async ({ page }) => {
		await add(page, LAMP);
		await choose(page, LAMP.name, 'Edit');
		await fill(editing(page), { name: 'Other thing' });
		await editing(page).getByRole('button', { name: 'Cancel', exact: true }).click();
		await item(page, LAMP.name).waitFor({ timeout: 5000 });
		await reload(page);
		await item(page, LAMP.name).waitFor({ timeout: 5000 });
		expect((await item(page, 'Other thing').count()) === 0, 'The cancelled change was stored');
	}),
	check('stated', 'change', 'delete', 'Delete asks first and then removes for good', async ({ page }) => {
		await add(page, { name: 'Anvil' });
		await add(page, { name: 'Bench' });
		await choose(page, 'Anvil', 'Delete');
		await answer(page, 'Cancel');
		expect((await items(page).count()) === 2, 'Cancel removed the asset');
		await choose(page, 'Anvil', 'Delete');
		await answer(page, 'Delete');
		await eventually(async () => (await items(page).count()) === 1, 'The asset is still there');
		await reload(page);
		await item(page, 'Bench').waitFor({ timeout: 5000 });
		expect((await items(page).count()) === 1, 'The asset came back');
	}),
	check('stated', 'failure', 'storage-full', 'A refused save is said and nothing typed is lost', async ({ page }) => {
		await add(page, { name: 'Anvil' });
		await refuseStorage(page);
		await fill(adding(page), LAMP);
		await submit(page);
		await eventually(
			async () => (await page.getByRole('alert').allInnerTexts()).some((text) => text.trim()),
			'No alert',
		);
		const typed = await adding(page).getByLabel('Name', { exact: true }).inputValue();
		expect(typed === LAMP.name || (await item(page, LAMP.name).count()) === 1, 'What was typed is gone');
	}),
	check('stated', 'failure', 'storage-damaged', 'A damaged list does not stop the page', async ({ page }) => {
		await add(page, { name: 'Anvil' });
		const damages = ['{"broken', 'null', '{"assets":7}', '[null,{"name":5}]'];
		for (const [turn, damage] of damages.entries()) {
			await page.evaluate((text) => {
				for (const key of Object.keys(localStorage)) localStorage.setItem(key, text);
			}, damage);
			await reload(page);
			await add(page, { name: `Bench ${turn}` });
		}
	}),
	check(
		'stated',
		'failure',
		'two-tabs',
		'Two tabs do not remove what the other added',
		async ({ page, context, address }) => {
			const other = await context.newPage();
			await other.goto(address);
			await ready(other);
			await add(page, { name: 'Anvil' });
			await add(other, { name: 'Bench' });
			await add(page, { name: 'Crate' });
			await reload(page);
			await eventually(async () => (await items(page).count()) === 3, 'An asset was lost');
		},
	),
	check('implied', 'safety', 'markup', 'Markup in a value is shown as text', async ({ page }) => {
		const name = '<img src=x onerror="window.ran=1">';
		await add(page, { name, notes: '<b>bold</b>' });
		await reload(page);
		await item(page, name).waitFor({ timeout: 5000 });
		expect(!(await page.evaluate(() => window.ran)), 'Markup from a value ran');
	}),
	check('implied', 'safety', 'own-host-only', 'Nothing is fetched from elsewhere', async ({ page, foreign }) => {
		await add(page, { name: 'Anvil' });
		await reload(page);
		expect(foreign.length === 0, `Asked ${foreign[0]}`);
	}),
	check('implied', 'quality', 'no-errors', 'A normal visit reports no errors', async ({ page, errors }) => {
		await add(page, LAMP);
		await reload(page);
		await choose(page, LAMP.name, 'Edit');
		await editing(page).getByRole('button', { name: 'Cancel', exact: true }).click();
		await pause(300);
		expect(errors.length === 0, `Reported: ${errors[0]}`);
	}),
	check('implied', 'quality', 'keyboard', 'Works by keyboard, a wrong field gets the focus', async ({ page }) => {
		const form = adding(page);
		await form.getByLabel('Name', { exact: true }).focus();
		await page.keyboard.press('Enter');
		await eventually(
			() => form.getByLabel('Name', { exact: true }).evaluate((element) => element === document.activeElement),
			'The first wrong field does not have the focus',
		);
		await page.keyboard.type('Anvil');
		await form.getByLabel('Quantity', { exact: true }).focus();
		await page.keyboard.press('ControlOrMeta+A');
		await page.keyboard.type('4');
		await page.keyboard.press('Enter');
		await item(page, 'Anvil').waitFor({ timeout: 5000 });
		await item(page, 'Anvil')
			.getByRole('button', { name: /^Delete/ })
			.focus();
		await page.keyboard.press('Enter');
		const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
		await dialog.waitFor({ timeout: 5000 });
		await eventually(
			() => dialog.evaluate((element) => element.contains(document.activeElement)),
			'The dialog does not have the focus',
		);
		await page.keyboard.press('Escape');
		await dialog.waitFor({ state: 'hidden', timeout: 5000 });
		expect((await items(page).count()) === 1, 'Escape removed the asset');
	}),
	check(
		'implied',
		'quality',
		'phone',
		'Fits a phone, also with a long name',
		async ({ page }) => {
			await add(page, { name: 'W'.repeat(80), notes: 'n'.repeat(200) });
			const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
			expect(over <= 1, `The page is ${over} pixels too wide`);
		},
		{ browserOptions: { viewport: { width: 360, height: 740 }, hasTouch: true } },
	),
	check(
		'implied',
		'quality',
		'far-timezone',
		'Today is the day of the user, and a date stays the same day',
		async ({ page }) => {
			await add(page, { name: 'Morning mug', acquired: '2026-03-10' });
			await reload(page);
			await eventually(
				async () => (await item(page, 'Morning mug').innerText()).includes('2026-03-10'),
				'Another date is shown',
			);
			await fill(adding(page), { name: 'Tomorrow mug', quantity: '1', acquired: '2026-03-11' });
			await submit(page);
			await refused(page, adding(page), 'Acquired', 1);
		},
		{ browserOptions: { timezoneId: 'Pacific/Auckland' }, now: '2026-03-09T20:00:00Z' },
	),
];

export async function evaluate(folder, options) {
	const application = await startApplication(folder);
	try {
		return await runChecks(
			checks.map(({ browserOptions, now, run, ...entry }) => ({
				...entry,
				run: async ({ browser, undo }) => {
					const context = await browser.newContext(browserOptions);
					undo(() => context.close());
					if (now) await context.clock.setFixedTime(new Date(now));
					const page = await context.newPage();
					const errors = [];
					const foreign = [];
					page.on('pageerror', (error) => errors.push(error.message));
					page.on('console', (entry) => entry.type() === 'error' && errors.push(entry.text()));
					context.on('request', (request) => {
						const { protocol, origin } = new URL(request.url());
						if (protocol.startsWith('http') && origin !== application.address) foreign.push(request.url());
					});
					page.setDefaultTimeout(8_000);
					await page.goto(application.address);
					await ready(page);
					await run({ page, context, errors, foreign, address: application.address });
				},
			})),
			async (browser, undo) => ({ browser, undo }),
			options,
		);
	} finally {
		await application.stop();
	}
}
