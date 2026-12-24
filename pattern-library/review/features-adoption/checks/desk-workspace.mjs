import { expect, runChecks } from '../../foundations-adoption/checks/harness.mjs';
import { until } from './app-server.mjs';

const PHONE = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true };
const button = (root, name) => root.getByRole('button', { name, exact: true });
const tab = (root, name) => root.getByRole('tab', { name, exact: true });
const panel = (root, kind) => root.locator(`[data-panel="${kind}"]:visible`);
const focused = (root) =>
	root
		.locator('[data-panel][data-focused="true"]:visible')
		.evaluateAll((found) => found.map((element) => element.dataset.panel));
const box = async (root, kind) => {
	expect((await panel(root, kind).count()) === 1, `${kind} is shown ${await panel(root, kind).count()} times`);
	return panel(root, kind).boundingBox();
};
const arrangement = async (page) =>
	page
		.locator('[data-panel]:visible')
		.evaluateAll((found) =>
			found.map((element) => `${element.dataset.panel}@${Math.round(element.getBoundingClientRect().x)}`).join(' '),
		);
const settle = (page) => page.waitForTimeout(700);

await runChecks('desk-workspace', ({ success, failure }) => {
	success('starts with Notes left, Preview right and one focused panel', async ({ open }) => {
		const page = await open();
		const [notes, preview] = [await box(page, 'notes'), await box(page, 'preview')];
		expect(notes.x + notes.width <= preview.x + 1, 'Notes is not left of Preview');
		expect(notes.width > 200 && notes.height > 200, 'the workspace does not fill the page');
		expect((await focused(page)).length === 1, `focused: ${await focused(page)}`);
	});
	success('Preview shows the note as it is typed', async ({ open }) => {
		const page = await open();
		await page.getByLabel('Note', { exact: true }).fill('hello panels');
		await panel(page, 'preview').getByText('hello panels').waitFor();
	});
	success('panels open, come to the front and take the focus, never twice', async ({ open }) => {
		const page = await open();
		await button(page, 'Open Log').click();
		await panel(page, 'log').waitFor();
		expect((await focused(page)).join() === 'log', `focused: ${await focused(page)}`);
		for (const name of ['Open Notes', 'Open Log', 'Open Preview', 'Open Log']) await button(page, name).click();
		for (const name of ['Notes', 'Preview', 'Log'])
			expect((await tab(page, name).count()) === 1, `${name} has ${await tab(page, name).count()} tabs`);
		expect((await focused(page)).join() === 'log', `focused at the end: ${await focused(page)}`);
	});
	success('Split right moves the focused panel into its own pane', async ({ open }) => {
		const page = await open();
		await button(page, 'Open Log').click();
		const before = (await page.locator('[data-panel]:visible').count()) + 1;
		await button(page, 'Split right').click();
		await settle(page);
		expect((await page.locator('[data-panel]:visible').count()) === before, 'no third pane');
		expect((await focused(page)).join() === 'log', `focused: ${await focused(page)}`);
		const boxes = await Promise.all(['notes', 'preview', 'log'].map((kind) => box(page, kind)));
		const [a, b, c] = boxes.sort((x, y) => x.x - y.x);
		expect(a.x + a.width <= b.x + 1 && b.x + b.width <= c.x + 1, 'the panes overlap');
	});
	success('the separator moves by arrow key and by pointer', async ({ open }) => {
		const page = await open();
		const separator = page.getByRole('separator').first();
		const start = (await box(page, 'notes')).width;
		await separator.focus();
		for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
		const byKey = (await box(page, 'notes')).width;
		expect(byKey > start, `arrow keys: ${start} to ${byKey}`);
		const at = await separator.boundingBox();
		await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
		await page.mouse.down();
		await page.mouse.move(at.x - 150, at.y + at.height / 2, { steps: 8 });
		await page.mouse.up();
		const byPointer = (await box(page, 'notes')).width;
		expect(byPointer < byKey - 80, `pointer: ${byKey} to ${byPointer}`);
	});
	success('the arrangement survives a reload', async ({ open }) => {
		const page = await open();
		await button(page, 'Open Log').click();
		await button(page, 'Split right').click();
		await page.getByRole('separator').first().focus();
		for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
		await settle(page);
		const before = await arrangement(page);
		await page.reload({ waitUntil: 'load' });
		await settle(page);
		expect((await arrangement(page)) === before, `${before} became ${await arrangement(page)}`);
	});
	success('a change right before the reload is kept, also when everything is closed', async ({ open }) => {
		const page = await open();
		await button(page, 'Close Notes').click();
		await page.reload({ waitUntil: 'load' });
		await settle(page);
		expect((await panel(page, 'notes').count()) === 0, 'the closed panel is back');
		await button(page, 'Close Preview').click();
		await settle(page);
		await page.reload({ waitUntil: 'load' });
		await settle(page);
		expect((await page.locator('[data-panel]:visible').count()) === 0, `back again: ${await arrangement(page)}`);
	});
	success('the note keeps its text when its panel moves', async ({ open }) => {
		const page = await open();
		await page.getByLabel('Note', { exact: true }).fill('keep me');
		await button(page, 'Close Preview').click();
		await button(page, 'Open Log').click();
		await button(page, 'Open Notes').click();
		await button(page, 'Split right').click();
		await settle(page);
		expect((await page.getByLabel('Note', { exact: true }).inputValue()) === 'keep me', 'the text is gone');
	});
	success('on a phone one panel is shown and every panel is reachable', async ({ open }) => {
		const page = await open('/', PHONE);
		for (const [name, kind] of [
			['Open Log', 'log'],
			['Open Notes', 'notes'],
			['Open Preview', 'preview'],
		]) {
			await button(page, name).click();
			await panel(page, kind).waitFor();
			expect((await page.locator('[data-panel]:visible').count()) === 1, 'more than one panel');
			expect((await focused(page)).join() === kind, `focused: ${await focused(page)}`);
		}
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
			'the page scrolls sideways',
		);
	});
	failure('closing keeps one focus, and closing everything leaves a way back', async ({ open }) => {
		const page = await open();
		await button(page, 'Close Notes').click();
		await until(async () => (await panel(page, 'notes').count()) === 0, 'Notes stays');
		expect((await focused(page)).join() === 'preview', `focused: ${await focused(page)}`);
		const { width } = await box(page, 'preview');
		expect(width > 900, `the empty pane keeps its place: ${width}`);
		await button(page, 'Close Preview').click();
		await until(async () => (await page.locator('[data-panel]:visible').count()) === 0, 'Preview stays');
		await button(page, 'Open Log').click();
		await panel(page, 'log').waitFor();
		expect((await focused(page)).join() === 'log', `focused: ${await focused(page)}`);
	});
	failure('damaged stored state gives the first arrangement', async ({ open }) => {
		const page = await open();
		await button(page, 'Open Log').click();
		await settle(page);
		const first = await arrangement(await open());
		for (const damage of ['{', '{"root":7}', 'null', '[]']) {
			const stored = await page.evaluate((value) => {
				for (const key of Object.keys(localStorage)) localStorage.setItem(key, value);
				return localStorage.length;
			}, damage);
			expect(stored > 0, 'nothing was stored');
			await page.reload({ waitUntil: 'load' });
			await settle(page);
			expect((await arrangement(page)) === first, `${damage}: ${await arrangement(page)}`);
		}
	});
	failure('a visit on a phone does not change the desktop arrangement', async ({ open }) => {
		const page = await open();
		await button(page, 'Open Log').click();
		await button(page, 'Split right').click();
		await settle(page);
		const before = (await arrangement(page)).split(' ').length;
		await page.setViewportSize(PHONE.viewport);
		await settle(page);
		await button(page, 'Open Notes').click();
		await button(page, 'Open Preview').click();
		await settle(page);
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.reload({ waitUntil: 'load' });
		await settle(page);
		expect((await arrangement(page)).split(' ').length === before, `${before} panes became ${await arrangement(page)}`);
	});
	failure('two workspaces on one page do not touch each other', async ({ open }) => {
		const page = await open('/two');
		const [a, b] = ['a', 'b'].map((id) => page.locator(`[data-workspace="${id}"]`));
		await a.getByLabel('Note', { exact: true }).fill('only in a');
		await panel(a, 'preview').getByText('only in a').waitFor();
		await button(a, 'Open Log').click();
		await settle(page);
		expect(!(await panel(b, 'preview').innerText()).includes('only in a'), 'the text crossed over');
		expect((await panel(b, 'log').count()) === 0, 'the panel opened in both');
		expect((await focused(a)).join() === 'log' && (await focused(b)).length === 1, 'the focus crossed over');
		await page.reload({ waitUntil: 'load' });
		await settle(page);
		expect((await panel(a, 'log').count()) === 1 && (await panel(b, 'log').count()) === 0, 'they share stored state');
	});
});
