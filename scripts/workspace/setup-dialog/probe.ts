import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { type BrowserContext, chromium, type Page } from 'playwright';
import { CONSENT_COOKIE } from '../../../src/lib/analytics/consent-cookie.ts';
import { answerChooser, capture, chooserIsOpen, clickAt, pause, press, until } from '../folder-access/desktop.ts';

const { values } = parseArgs({
	options: {
		site: { type: 'string', default: 'http://localhost:5173' },
		shots: { type: 'string' },
		inside: { type: 'boolean' },
	},
});
if (!values.inside) {
	const again = [
		'node',
		'--experimental-strip-types',
		'--no-warnings',
		import.meta.filename,
		'--inside',
		...process.argv.slice(2),
	];
	const session = [
		'sh',
		'-c',
		'openbox >/dev/null 2>&1 & sleep 1; "$@"; code=$?; kill %1 2>/dev/null; exit $code',
		'sh',
		...again,
	];
	const { status } = spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1000x700x24', ...session], { stdio: 'inherit' });
	process.exit(status ?? 1);
}

const EXECUTABLE = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium';
const DENY_RETURNING_VISIT = [285, 395] as const;
/** Where the icon stands once the wide sign-in button beside it has shrunk. */
const SIGN_IN_BUTTON_MS = 15_000;
const FILE_ACCESS_ICON = [855, 63] as const;
const REMOVE_ACCESS = [747, 194] as const;
const QUESTION_MS = 1800;

const home = mkdtempSync(join(tmpdir(), 'setup-dialog-'));
const plans = join(home, 'Documents/plans');
const made = join(plans, 'Velociraptor');
const notes = join(home, 'Documents/notes');
for (const folder of [
	'Documents/plans',
	'Documents/empty',
	'Documents/notes/letters',
	'Documents/notes/scans',
	'.config',
	'profile',
])
	mkdirSync(join(home, folder), { recursive: true });
writeFileSync(join(home, '.config/user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
writeFileSync(join(plans, 'taxes.txt'), 'private');
writeFileSync(join(notes, 'today.md'), 'kept as it is');
writeFileSync(join(notes, 'letters/to-ada.md'), 'dear Ada');
writeFileSync(join(notes, 'scans/receipt.pdf'), 'no document');

const shots = values.shots && resolve(values.shots);
if (shots) mkdirSync(shots, { recursive: true });
const shoot = (name: string) => shots && capture(join(shots, `${name}.png`));

let context: BrowserContext | undefined;
let page: Page;

async function start() {
	context = await chromium.launchPersistentContext(join(home, 'profile'), {
		executablePath: EXECUTABLE,
		headless: false,
		viewport: null,
		ignoreDefaultArgs: ['--enable-automation'],
		args: ['--no-sandbox', '--window-size=1000,700', '--window-position=0,0'],
		env: { ...(process.env as Record<string, string>), HOME: home, LANG: 'C.UTF-8', CHROMIUM_KEEP_HOME: '1' },
	});
	await context.addCookies([
		{ name: CONSENT_COOKIE, value: 'necessary', url: values.site },
		{ name: 'theme', value: 'light', url: values.site },
	]);
	// Without a manifest Chrome offers no installation, whose icon would stand where the file access icon is clicked.
	await context.addInitScript(() => {
		new MutationObserver(() => document.querySelector('link[rel=manifest]')?.remove()).observe(document, {
			childList: true,
			subtree: true,
		});
	});
	page = context.pages()[0];
	await openDialog();
}

async function openDialog() {
	await page.goto(`${values.site}/impressum`);
	await page.evaluate(async () => {
		const fixture = '/src/lib/components/workspace/setup-dialog.fixture.ts';
		const { openSetupDialog } = await import(fixture);
		openSetupDialog('en', (connection: unknown) => Object.assign(globalThis, { connection }));
	});
	await page.getByRole('dialog').waitFor();
}

const button = (name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true });
const click = (name: string) => button(name).click({ noWaitAfter: true });
const says = (text: string) => page.getByRole('dialog').getByText(text).first().waitFor({ timeout: 8000 });
const named = () => page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Velociraptor');

/** The dialog closes by itself and hands over what it connected. */
async function connectedTo(name: string) {
	await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 8000 });
	assert.equal(await page.evaluate('connection.name'), name);
}

const remember = () =>
	page.evaluate(`import('/src/lib/workspace/remembered-folders.ts').then(({ rememberFolder }) =>
		rememberFolder(connection.folder, connection.workspace))`);
const use = <T>(code: string) =>
	page.evaluate(`(async () => { const { storage } = connection; ${code} })()`) as Promise<T>;

async function answerQuestion(name: string, ...keys: string[]) {
	await pause(QUESTION_MS);
	shoot(name);
	press(...keys);
}

async function step(name: string, work: () => Promise<void>) {
	try {
		await work();
		console.info(`ok    ${name}`);
	} catch (error) {
		shoot('stopped');
		console.error((await page.getByRole('dialog').allInnerTexts()).join('\n'));
		console.error(`FAIL  ${name}\n${(error as Error).message}`);
		throw error;
	}
}

try {
	await start();
	await step('closing the folder window connects nothing', async () => {
		await click('Create a workspace');
		await says('We keep no copy');
		await named();
		shoot('create');
		await click('Choose folder');
		await until('the folder chooser', chooserIsOpen);
		await pause(300);
		press('Escape');
		await says('No folder was connected');
	});
	await step('refusing the question creates nothing', async () => {
		await click('Choose folder');
		await answerChooser(plans);
		await answerQuestion('edit-question', 'Return');
		await says('No folder was connected');
		assert.deepEqual(readdirSync(plans), ['taxes.txt']);
	});
	await step('allowing it creates one folder beside the files that were there', async () => {
		await click('Choose folder');
		await answerChooser(plans);
		await answerQuestion('edit-question-again', 'Tab', 'Return');
		await connectedTo('Velociraptor');
		await remember();
		assert.deepEqual(readdirSync(plans).sort(), ['Velociraptor', 'taxes.txt']);
		assert.deepEqual(readdirSync(made), ['workspace.json']);
		assert.equal(readFileSync(join(plans, 'taxes.txt'), 'utf8'), 'private');
	});
	const ref = "{ project: 'project-one', document: 'document-one' }";
	await step('documents are ordinary files, saved, renamed and checked against other programs', async () => {
		const saved = await use<{ status: string }[]>(`
			const created = await storage.createProject({ id: 'project-one', name: 'Budget' });
			const first = await storage.createDocument('project-one', { id: 'document-one', path: 'notes/plan.md' }, 'first');
			const second = await storage.saveDocument(${ref}, 'second', first.value);
			const moved = await storage.moveDocument(${ref}, 'notes/Plan.md');
			const away = await storage.moveDocument(${ref}, 'archive/Plan.md');
			const history = await storage.earlierRevisions(${ref});
			return [created, first, second, moved, away, history];`);
		assert.deepEqual(
			saved.map(({ status }) => status),
			Array(6).fill('done'),
		);
		const project = join(made, 'projects/Budget');
		assert.equal(readFileSync(join(project, 'archive/Plan.md'), 'utf8'), 'second');
		assert.deepEqual(readdirSync(join(project, 'notes')), []);
		await use(`globalThis.shown = (await storage.readDocument(${ref})).value;`);
		writeFileSync(join(project, 'archive/Plan.md'), 'changed by another program');
		const stale = await use(`return storage.saveDocument(${ref}, 'third', shown.revision);`);
		assert.deepEqual(stale, { status: 'refused', reason: 'conflict', stored: 'unchanged' });
		assert.equal(readFileSync(join(project, 'archive/Plan.md'), 'utf8'), 'changed by another program');
	});
	await step('withdrawn access is refused, and Reconnect asks again', async () => {
		await pause(SIGN_IN_BUTTON_MS);
		clickAt(...FILE_ACCESS_ICON);
		await pause(700);
		shoot('revoke');
		clickAt(...REMOVE_ACCESS);
		await pause(500);
		const refused = await use('return storage.projects();');
		assert.deepEqual(refused, { status: 'refused', reason: 'access-lost', stored: 'unchanged' });
		await openDialog();
		await click('Reconnect');
		await answerQuestion('after-revoking', 'Tab', 'Return');
		await connectedTo('Velociraptor');
	});
	await step('creating there again offers the workspace that exists', async () => {
		await openDialog();
		await click('Create a workspace');
		await named();
		await click('Choose folder');
		await answerChooser(plans);
		await pause(QUESTION_MS);
		if (!(await page.getByText('We found one in Velociraptor').isVisible())) press('Tab', 'Return');
		await says('We found one in Velociraptor and changed nothing');
	});
	await step('after a restart the browser asks about the folder, and no is explained', async () => {
		await context?.close();
		await start();
		await click('Reconnect');
		await pause(QUESTION_MS);
		shoot('returning-visit');
		clickAt(...DENY_RETURNING_VISIT);
		await says('The browser has no permission');
		await click('Reconnect');
		await answerQuestion('asked-again', 'Tab', 'Return');
		await connectedTo('Velociraptor');
		assert.equal((await use<{ value: unknown[] }>('return storage.projects();')).value.length, 1);
	});
	await step('a moved folder and another one in its place are told apart', async () => {
		renameSync(made, `${made}-moved`);
		const lost = await use('return storage.projects();');
		assert.deepEqual(lost, { status: 'refused', reason: 'access-lost', stored: 'unchanged' });
		await openDialog();
		await says('The folder is no longer there');
		assert.equal(await button('Reconnect').count(), 0);
		mkdirSync(made);
		const other = '{"kind":"portable-workspace","format":1,"id":"another-one"}';
		writeFileSync(join(made, 'workspace.json'), other);
		await openDialog();
		await says('The folder is no longer there');
		assert.equal(await button('Reconnect').count(), 0);
		assert.deepEqual(readdirSync(made), ['workspace.json']);
		assert.equal(readFileSync(join(made, 'workspace.json'), 'utf8'), other);
	});
	await step('the moved one opens at its new place', async () => {
		// The folder window completes a typed path to an only child folder, so there have to be two.
		mkdirSync(join(`${made}-moved`, 'scans'));
		await click('Open a folder');
		await click('Choose folder');
		await answerChooser(`${made}-moved`);
		await pause(QUESTION_MS);
		shoot('open-moved');
		await connectedTo('Velociraptor');
	});
	await step('an empty folder made for it is used itself', async () => {
		await openDialog();
		await click('Create a workspace');
		await named();
		await page.getByRole('radio').nth(1).click();
		await click('Choose folder');
		await answerChooser(join(home, 'Documents/empty'));
		await answerQuestion('dedicated-question', 'Tab', 'Return');
		await connectedTo('Velociraptor');
		assert.ok(existsSync(join(home, 'Documents/empty/workspace.json')));
	});
	await step('a folder of notes is used where it is, after saying what would be added', async () => {
		await openDialog();
		await click('Open a folder');
		await click('Choose folder');
		await answerChooser(notes);
		await answerQuestion('notes-question', 'Tab', 'Return');
		await says('Files that become documents of the project: 2');
		await says('Other files that stay as they are: 1');
		shoot('use-notes');
		assert.deepEqual(readdirSync(notes).sort(), ['letters', 'scans', 'today.md']);
		await click('Use this folder');
		await connectedTo('notes');
		assert.deepEqual(readdirSync(notes).sort(), ['letters', 'project.json', 'scans', 'today.md', 'workspace.json']);
		assert.equal(readFileSync(join(notes, 'letters/to-ada.md'), 'utf8'), 'dear Ada');
	});
} catch {
	process.exitCode = 1;
} finally {
	await context?.close();
	rmSync(home, { recursive: true, force: true });
}
