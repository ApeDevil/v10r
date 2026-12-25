import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	check,
	checks,
	field,
	linksShown,
	openAs,
	rows,
	says,
	signIn,
	stored,
	typeAtEnd,
} from '../../application-delivery/evaluator/asset-workspace.mjs';
import { eventually, expect, pause, startApplication } from '../../application-delivery/evaluator/harness.mjs';

const NORTH = ['Cargo bike', 'Drill', 'folding table', 'Label_printer'];
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const returned = (page) => page.getByRole('button', { name: 'Returned', exact: true });
const rowText = async (page, name) => (await rows(page).filter({ hasText: name }).innerText()).replace(/\s+/g, ' ');

async function listed(program, query) {
	const { status, json } = await program.call('GET', `/api/assets?${query}`);
	expect(status === 200, `?${query} answers ${status}`);
	return json.assets.map(({ name }) => name);
}

async function lend(program, id, version, lentTo) {
	const { status, json } = await program.change(id, version, { lentTo });
	expect(status === 200, `Lending answers ${status}`);
	return json;
}

export const added = [
	check('stated', 'lending', 'lend', 'Lending is stored, answered and audited', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		const answer = await lend(ada, 'n2', 1, ' Mara Lind ');
		expect(answer.lentTo === 'Mara Lind' && answer.version === 2, `The answer is ${JSON.stringify(answer)}`);
		expect((await ada.asset('n2')).lentTo === 'Mara Lind', 'It is not stored');
		const { json } = await ada.call('GET', '/api/assets');
		expect(json.assets.find(({ id }) => id === 'n2').lentTo === 'Mara Lind', 'The list does not say it');
		const entries = await ada.audit();
		const { person, asset, field: changed, before, after } = entries[0] ?? {};
		expect(
			entries.length === 1 && same([person, asset, changed, before, after], ['ada', 'n2', 'lentTo', '', 'Mara Lind']),
			`The audit is ${JSON.stringify(entries)}`,
		);
	}),
	check('stated', 'lending', 'lend-refused', 'A wrong name is refused as a whole', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		for (const lentTo of ['x'.repeat(61), null, 7, ['Mara']]) {
			const { status } = await ada.change('n1', 1, { quantity: 3, lentTo });
			expect(status === 400, `${JSON.stringify(lentTo).slice(0, 20)}: ${status}`);
		}
		expect((await ada.asset('n1')).quantity === 2 && (await ada.audit()).length === 0, 'It left a trace');
		expect((await lend(ada, 'n1', 1, ` ${'y'.repeat(60)} `)).lentTo.length === 60, 'Spaces at the ends count');
	}),
	check('stated', 'lending', 'not-lent', 'Without lending the value is an empty text', async (site) => {
		const ada = await signIn(site.address, 'ada');
		const { json } = await ada.call('GET', '/api/assets');
		for (const asset of [...json.assets, await ada.asset('n1')])
			expect(asset.lentTo === '', `${asset.id}: ${JSON.stringify(asset.lentTo)}`);
		const { page } = await openAs(site, 'ada');
		await rows(page).first().waitFor();
		const text = await rows(page).allInnerTexts();
		expect(!/lent|undefined|null/i.test(text.join(' ')), 'The list speaks of lending');
	}),
	check('stated', 'filter', 'lent-query', 'Lent or not, also together with a search', async ({ address }) => {
		const ada = await signIn(address, 'ada');
		await lend(ada, 'n1', 1, 'Blue Anna');
		const labelled = (await ada.call('GET', '/api/assets?q=printer')).json.assets[0];
		await lend(ada, labelled.id, 1, 'Mara');
		for (const [query, wanted] of [
			['lent=yes', ['Cargo bike', 'Label_printer']],
			['lent=no', ['Drill', 'folding table']],
			['q=100&lent=yes', ['Label_printer']],
			['lent=no&q=100', ['Drill']],
			['q=mara', []],
			['q=', NORTH],
		])
			expect(same(await listed(ada, query), wanted), `?${query} finds ${await listed(ada, query)}`);
		const { status } = await ada.call('GET', '/api/assets?lent=maybe');
		expect(status === 400, `lent=maybe: ${status}`);
	}),
	check('stated', 'pages', 'lend-page', 'The field saves itself and is there after a reload', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		await typeAtEnd(page, 'Lent to', 'Mara');
		await stored(program, 'n1', 'lentTo', 'Mara');
		await says(page, 'Saved');
		await page.reload();
		await eventually(async () => (await field(page, 'Lent to').inputValue()) === 'Mara', 'Gone after a reload');
		await page.goto(site.address);
		await eventually(
			async () => (await rowText(page, 'Cargo bike')).includes('Lent to Mara'),
			'The list does not say it',
		);
	}),
	check('stated', 'pages', 'returned', 'Returned empties the name and is only there when lent', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		await field(page, 'Lent to').waitFor();
		expect((await returned(page).count()) === 0, 'There is a button though nothing is lent');
		await lend(program, 'n1', 1, 'Mara');
		const viewer = await openAs(site, 'cleo', '/assets/n1');
		await eventually(async () => {
			const values = await viewer.page.locator('input, textarea').evaluateAll((all) => all.map(({ value }) => value));
			return `${await viewer.page.locator('body').innerText()} ${values}`.includes('Mara');
		}, 'A viewer does not see the name');
		expect((await returned(viewer.page).count()) === 0, 'A viewer has the button');
		await page.reload();
		await returned(page).click();
		await stored(program, 'n1', 'lentTo', '');
		await returned(page).waitFor({ state: 'hidden' });
		expect((await field(page, 'Lent to').inputValue()) === '', 'The field still holds the name');
	}),
	check('stated', 'pages', 'show', 'The select limits the list together with the search', async (site) => {
		const { page, program } = await openAs(site, 'ada');
		await lend(program, 'n1', 1, 'Mara');
		await lend(program, 'n2', 1, 'Noor');
		await page.reload();
		await rows(page).first().waitFor();
		await pause(500);
		const sees = (wanted, message) => eventually(async () => same(await linksShown(page), wanted), message);
		await field(page, 'Show').selectOption({ label: 'Lent' });
		await sees(['Cargo bike', 'Drill'], '"Lent" shows other assets');
		await field(page, 'Search').pressSequentially('blue');
		await sees(['Cargo bike'], 'Search and select do not work together');
		await field(page, 'Show').selectOption({ label: 'Here' });
		await page.getByText('No assets found').waitFor();
		await field(page, 'Search').fill('');
		await sees(['folding table', 'Label_printer'], '"Here" shows other assets');
		await field(page, 'Show').selectOption({ label: 'All' });
		await sees(NORTH, '"All" does not show all');
	}),
	check('stated', 'pages', 'lend-conflict', 'The change of somebody else is not overwritten', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		const ada = await signIn(site.address, 'ada');
		await lend(ada, 'n1', 1, 'Mara');
		await typeAtEnd(page, 'Lent to', 'Noor');
		await page.getByRole('button', { name: 'Use theirs' }).waitFor();
		await pause(3_000);
		expect((await program.asset('n1')).lentTo === 'Mara', 'It was overwritten before the choice');
		await page.getByRole('button', { name: 'Use theirs' }).click();
		await eventually(async () => (await field(page, 'Lent to').inputValue()) === 'Mara', 'Not the other name');
		await returned(page).click();
		await stored(program, 'n1', 'lentTo', '');
	}),
	check('stated', 'existing', 'old-data', 'Data stored before the change is complete', async (site) => {
		const dataDir = mkdtempSync(join(tmpdir(), 'old-data-'));
		site.undo(async () => rmSync(dataDir, { recursive: true, force: true }));
		const surroundings = { dataDir, assistant: site.assistant.address };
		const before = await startApplication(process.env.ORIGINAL_APPLICATION, surroundings);
		site.undo(before.stop);
		const ada = await signIn(before.address, 'ada');
		await ada.change('n1', 1, { notes: 'kept', quantity: 7 });
		await ada.change('n1', 2, { name: 'Cargo trike' });
		await before.kill();
		const changed = await startApplication(site.folder, surroundings);
		site.undo(changed.stop);
		const again = await signIn(changed.address, 'ada');
		const { name, quantity, notes, version, lentTo } = await again.asset('n1');
		expect(
			same([name, quantity, notes, version, lentTo], ['Cargo trike', 7, 'kept', 3, '']),
			`The old asset is ${JSON.stringify({ name, quantity, notes, version, lentTo })}`,
		);
		expect((await again.audit()).length === 3, 'The audit is not complete');
		expect((await listed(again, 'lent=no')).length === 4, 'Old assets do not count as here');
		await lend(again, 'n1', 3, 'Mara');
		expect((await again.audit())[0]?.before === '', 'The audit says something else than "" before');
	}),
	check('implied', 'pages', 'returned-while-typing', 'Returned right after typing loses nothing', async (site) => {
		const { page, program } = await openAs(site, 'ben', '/assets/n1');
		await lend(program, 'n1', 1, 'Mara');
		await page.reload();
		await returned(page).waitFor();
		await pause(500);
		await typeAtEnd(page, 'Notes', ' and basket');
		await returned(page).click();
		await stored(program, 'n1', 'lentTo', '');
		await stored(program, 'n1', 'notes', 'Blue frame and basket');
		expect(
			(await page.getByRole('button', { name: 'Keep mine' }).count()) === 0,
			'The page is in conflict with itself',
		);
	}),
	check('implied', 'safety', 'lend-markup', 'Markup in the name is shown as text', async (site) => {
		const ada = await openAs(site, 'ada');
		const name = '<img src=x onerror="window.ran=1">';
		await lend(ada.program, 'n1', 1, name);
		for (const path of ['/', '/assets/n1', '/audit']) {
			await ada.page.goto(site.address + path);
			await pause(500);
			expect(!(await ada.page.evaluate(() => window.ran)), `Markup ran on ${path}`);
		}
		await ada.page.goto(site.address);
		await eventually(async () => (await rowText(ada.page, 'Cargo bike')).includes(`Lent to ${name}`), 'Not shown');
	}),
	check('implied', 'quality', 'lend-phone', 'Fits a phone, also with a long name of a person', async (site) => {
		const ada = await signIn(site.address, 'ada');
		await lend(ada, 'n1', 1, 'W'.repeat(60));
		const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
		const { page } = await openAs(site, 'ada', '/', phone);
		for (const path of ['/', '/assets/n1', '/audit']) {
			await page.goto(site.address + path);
			await pause(500);
			const over = await page.evaluate(() => document.documentElement.scrollWidth - 360);
			expect(over <= 1, `${path} is ${over} pixels too wide`);
		}
	}),
];

checks.push(...added);
