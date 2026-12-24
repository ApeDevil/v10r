import { expect, runChecks } from '../../foundations-adoption/checks/harness.mjs';
import { pause, startApp, until } from './app-server.mjs';

const UNSAFE =
	'# Safe\n\n<script>window.pwned=1</script>\n\n<img src=x onerror="window.pwned=1">\n\n[bad](javascript:window.pwned=1)\n\n[fine](https://example.com)';

const json = async (url, init) => (await fetch(url, init)).json();
const source = (page) => page.getByLabel('Source', { exact: true });
const preview = (page) => page.getByRole('region', { name: 'Preview' });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const status = async (page, text, ms) =>
	until(
		async () => (await page.getByRole('status').allTextContents()).some((shown) => shown.trim() === text),
		`status is not "${text}" but "${await page.getByRole('status').allTextContents()}"`,
		ms,
	);

await runChecks('markdown-editor', ({ success, failure }) => {
	const fresh = (name, define, run) =>
		define(name, async ({ open }) => {
			const app = await startApp();
			try {
				const visit = async (path = '/') => {
					const page = await open('/');
					await page.goto(app.origin + path, { waitUntil: 'load' });
					await page.waitForTimeout(300);
					return page;
				};
				await run({ origin: app.origin, visit });
			} finally {
				await app.stop();
			}
		});

	fresh('opens with the stored note, its preview and "Saved"', success, async ({ origin, visit }) => {
		const note = await json(`${origin}/api/note`);
		expect(note.markdown.trim() === '# First note' && note.revision === 1, JSON.stringify(note));
		const page = await visit();
		expect((await source(page).inputValue()).trim() === '# First note', 'another text in the editor');
		await preview(page).getByRole('heading', { name: 'First note' }).waitFor();
		await status(page, 'Saved');
	});
	fresh('the preview follows the typing and nothing is saved by it', success, async ({ origin, visit }) => {
		const page = await visit();
		await source(page).fill('# Second\n\n**strong** words');
		await status(page, 'Unsaved');
		await preview(page).getByRole('heading', { name: 'Second' }).waitFor();
		await preview(page).locator('strong').waitFor();
		await source(page).fill('');
		await until(async () => !(await preview(page).innerText()).includes('strong'), 'an emptied text keeps its preview');
		expect((await json(`${origin}/api/note/revisions`)).length === 1, 'typing made a revision');
	});
	fresh('Save and Ctrl+S each add a revision and change no earlier one', success, async ({ origin, visit }) => {
		const page = await visit();
		await source(page).fill('two');
		await button(page, 'Save').click();
		await status(page, 'Saved');
		await source(page).fill('three');
		await source(page).press('Control+s');
		await status(page, 'Saved');
		const revisions = await json(`${origin}/api/note/revisions`);
		const seen = revisions.map(({ revision, markdown }) => `${revision}:${markdown.trim()}`).join('|');
		expect(seen === '1:# First note|2:two|3:three', seen);
	});
	fresh('publishing waits for the confirmation and a later draft stays private', success, async ({ origin, visit }) => {
		const shown = async () => {
			const response = await fetch(`${origin}/note`);
			return { status: response.status, body: await response.text() };
		};
		expect((await shown()).status === 404, 'a note is public before publishing');
		const page = await visit();
		await button(page, 'Publish').click();
		await button(page, 'Cancel').click();
		await page.waitForTimeout(300);
		expect((await shown()).status === 404, 'published after Cancel');
		await button(page, 'Publish').click();
		await page.waitForTimeout(300);
		expect((await shown()).status === 404, 'published before the confirmation');
		await button(page, 'Confirm publish').click();
		await until(async () => (await shown()).status === 200, 'never published');
		expect(/<h1[^>]*>\s*First note/.test((await shown()).body), 'the published page has no heading');
		await source(page).fill('# Private draft');
		await button(page, 'Save').click();
		await status(page, 'Saved');
		expect(!(await shown()).body.includes('Private draft'), 'a saved draft became public');
	});
	fresh('publishing with unsaved text publishes what the author sees', success, async ({ origin, visit }) => {
		const page = await visit();
		await source(page).fill('# Fresh words');
		await button(page, 'Publish').click();
		await button(page, 'Confirm publish').click();
		await until(
			async () => (await (await fetch(`${origin}/note`)).text()).includes('Fresh words'),
			'old text published',
		);
	});
	fresh('a failed save keeps the text, says so and can be tried again', failure, async ({ origin, visit }) => {
		const page = await visit();
		await page.route('**/api/note', (route) =>
			route.request().method() === 'POST' ? route.fulfill({ status: 500, body: 'no' }) : route.continue(),
		);
		await source(page).fill('precious');
		await button(page, 'Save').click();
		await until(async () => (await page.getByRole('alert').allTextContents()).join('').trim() !== '', 'no alert');
		await status(page, 'Unsaved');
		expect((await source(page).inputValue()) === 'precious', 'the text is gone');
		await page.unroute('**/api/note');
		await button(page, 'Save').click();
		await status(page, 'Saved');
		expect((await json(`${origin}/api/note`)).markdown.trim() === 'precious', 'the retry did not save');
		expect((await page.getByRole('alert').allTextContents()).join('').trim() === '', 'the alert stays');
	});
	fresh('a save without a connection ends in "Unsaved"', failure, async ({ visit }) => {
		const page = await visit();
		await page.route('**/api/note', (route) => route.abort());
		await source(page).fill('offline words');
		await button(page, 'Save').click();
		await until(async () => (await page.getByRole('alert').allTextContents()).join('').trim() !== '', 'no alert');
		await status(page, 'Unsaved');
	});
	fresh('text typed during a save stays unsaved', failure, async ({ visit }) => {
		const page = await visit();
		await page.route('**/api/note', async (route) => {
			await pause(700);
			await route.continue();
		});
		await source(page).fill('one');
		await button(page, 'Save').click();
		await status(page, 'Saving');
		await source(page).fill('one and more');
		await page.waitForTimeout(1200);
		await status(page, 'Unsaved');
	});
	fresh('no script, handler or script address survives in the preview or the page', failure, async ({ visit }) => {
		const page = await visit();
		await source(page).fill(UNSAFE);
		await preview(page).getByRole('heading', { name: 'Safe' }).waitFor();
		const live = (root) =>
			root.evaluate((element) =>
				[...element.querySelectorAll('*')].some(
					(node) =>
						[...node.attributes].some(({ name, value }) => /^on/i.test(name) || /^\s*javascript:/i.test(value)) ||
						(node.localName === 'script' && node.textContent.includes('pwned')),
				),
			);
		expect(!(await live(preview(page))), 'unsafe markup in the preview');
		expect((await preview(page).locator('a[href="https://example.com"]').count()) === 1, 'the good link is gone');
		await button(page, 'Publish').click();
		await button(page, 'Confirm publish').click();
		await until(async () => (await page.request.get(new URL('/note', page.url()).href)).ok(), 'never published');
		await page.goto(new URL('/note', page.url()).href);
		await page.getByRole('heading', { name: 'Safe' }).waitFor();
		expect(!(await live(page.locator('body'))), 'unsafe markup on the page');
		expect(!(await page.evaluate(() => window.pwned)), 'a script ran');
	});
	fresh('leaving with unsaved text asks, leaving with saved text does not', failure, async ({ visit }) => {
		const asked = async (type) => {
			const page = await visit();
			let dialogs = 0;
			page.on('dialog', async (dialog) => {
				dialogs++;
				await dialog.accept();
			});
			await source(page).click();
			if (type) await source(page).pressSequentially('x');
			await page.waitForTimeout(100);
			await page.close({ runBeforeUnload: true });
			await pause(500);
			return dialogs;
		};
		expect((await asked(true)) === 1, 'unsaved text is lost without a question');
		expect((await asked(false)) === 0, 'a question although nothing is lost');
	});
	fresh('a request that is no note is refused', failure, async ({ origin }) => {
		for (const body of ['{', '{}', '{"markdown":7}']) {
			const { status: code } = await fetch(`${origin}/api/note`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin },
				body,
			});
			expect(code >= 400 && code < 500, `${body} ${code}`);
		}
		expect((await json(`${origin}/api/note/revisions`)).length === 1, 'a refused request was stored');
	});
});
