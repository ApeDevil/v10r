import { createHash } from 'node:crypto';
import type { Locator, Page } from 'playwright';
import { SHEET_FIXTURE } from '../../../src/lib/components/desk/supply/supply-fixtures.ts';
import type { SupplyEvent } from '../../../src/lib/desk/supply-log.ts';
import type { IdleReading } from './idle-recorder.ts';
import type {
	ActivationReading,
	IdleWindowReading,
	RecordedRequest,
	ServerReading,
	TaskRecord,
	WorkReading,
} from './trial-line.ts';

const SHEET = 'Budget sheet';
const NOTES = 'Notes';
export const NOTES_TEXT = '# Edited notes';
const WAIT = { timeout: 60_000 };

export interface DeskTask {
	page: Page;
	url: string;
	navigate: 'goto' | 'reload';
	mark: (window: string) => void;
	metrics: () => Promise<Record<string, number>>;
	idleReading: (() => Promise<IdleReading>) | null;
	captureStacks: ((on: boolean) => Promise<void>) | null;
	idleMs: { S1: number; S8: number; S10: number };
	server: () => Promise<ServerReading | null>;
	heap: (() => Promise<number>) | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function supplyLog(page: Page): Promise<SupplyEvent[]> {
	return page.evaluate(() => {
		const log = (globalThis as unknown as { __afsSupplyLog?: { snapshot(): unknown[] } }).__afsSupplyLog;
		return (log ? log.snapshot() : []) as never;
	}) as Promise<SupplyEvent[]>;
}

export async function shellReady(page: Page) {
	await page.waitForFunction(
		() => {
			const log = (
				globalThis as unknown as {
					__afsSupplyLog?: { snapshot(): Array<{ unit: { id: string }; type: string }> };
				}
			).__afsSupplyLog;
			return log?.snapshot().some((event) => event.unit.id === 'catalog' && event.type === 'mounted') ?? false;
		},
		undefined,
		WAIT,
	);
}

function awaitEvent(page: Page, unitPrefix: string, afterSeq: number, needsMount: boolean) {
	return page.waitForFunction(
		([prefix, seq, mount]) => {
			const log = (
				globalThis as unknown as {
					__afsSupplyLog: { snapshot(): Array<{ seq: number; unit: { id: string }; type: string }> };
				}
			).__afsSupplyLog;
			let mounted = !mount;
			for (const event of log.snapshot()) {
				if (event.seq <= (seq as number) || !event.unit.id.startsWith(prefix as string)) continue;
				if (event.type === 'mounted') mounted = true;
				if (mounted && event.type === 'shown') return true;
			}
			return false;
		},
		[unitPrefix, afterSeq, needsMount] as const,
		WAIT,
	);
}

function untilMounted(page: Page, unitPrefix: string) {
	return page.waitForFunction(
		(prefix) =>
			(
				globalThis as unknown as {
					__afsSupplyLog: { snapshot(): Array<{ unit: { id: string }; type: string }> };
				}
			).__afsSupplyLog
				.snapshot()
				.some((event) => event.unit.id.startsWith(prefix) && event.type === 'mounted'),
		unitPrefix,
		WAIT,
	);
}

const twoFrames = (page: Page) =>
	page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const phone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 600;

export const catalogBar = (page: Page) =>
	page.getByRole('toolbar', { name: phone(page) ? 'Desk panels' : /activity bar/i });

const notesPreview = (page: Page) => page.getByTestId('supply-document').locator('.markdown-prose');

const catalogButton = (page: Page, label: string) => catalogBar(page).getByRole('button', { name: label, exact: true });

function sheetCell(page: Page, row: number, col: number): Locator {
	return page
		.getByTestId('supply-sheet')
		.locator('tbody tr')
		.nth(row)
		.locator('td')
		.nth(col + 1);
}

async function savedEdits(page: Page): Promise<number> {
	return (await supplyLog(page)).filter(
		(event) => event.type === 'data-settled' && event.detail.store === 'local-storage' && event.detail.edit === 'saved',
	).length;
}

async function untilSaved(page: Page, before: number) {
	for (let waited = 0; waited < 5000; waited += 100) {
		if ((await savedEdits(page)) > before) return;
		await sleep(100);
	}
	throw new Error('edit was not saved');
}

async function editCell(page: Page, row: number, col: number, value: string) {
	const saved = await savedEdits(page);
	const unchanged = (await sheetCell(page, row, col).innerText()) === value;
	await sheetCell(page, row, col).dblclick();
	await page.keyboard.press('ControlOrMeta+A');
	await page.keyboard.type(value);
	await page.keyboard.press('Enter');
	if (!unchanged) await untilSaved(page, saved);
}

async function closeShownPanel(page: Page, label: string) {
	if (phone(page)) {
		await page.getByRole('button', { name: 'More panel actions' }).click();
		await page.getByRole('menuitem', { name: 'Close current panel', exact: true }).click();
		await page.getByRole('menu').waitFor({ state: 'detached', ...WAIT });
	} else {
		await page.getByRole('button', { name: `Close ${label}` }).click();
	}
}

async function showPanel(page: Page, label: string) {
	if (phone(page)) await catalogButton(page, label).click();
	else await page.getByRole('tab', { name: label }).click();
}

function work(before: Record<string, number>, after: Record<string, number>): WorkReading {
	const delta = (name: string) => {
		const b = before[name] ?? 0;
		const a = after[name] ?? 0;
		return a >= b ? a - b : a;
	};
	return {
		taskMs: delta('TaskDuration') * 1000,
		scriptMs: delta('ScriptDuration') * 1000,
		layouts: delta('LayoutCount'),
		styles: delta('RecalcStyleCount'),
	};
}

function sheetDigest(cells: string[]): string {
	return createHash('sha256').update(JSON.stringify(cells)).digest('hex').slice(0, 12);
}

const SHEET_GRID = { rows: 12, columns: 'ABCDEF' };

export function expectedSheetDigest(): string {
	const cells: Record<string, string> = Object.fromEntries(
		Object.entries(SHEET_FIXTURE).map(([address, cell]) => [address, String(cell.v)]),
	);
	cells.B2 = '5';
	cells.B6 = String([2, 3, 4, 5].reduce((sum, row) => sum + Number(cells[`B${row}`]), 0));
	const texts: string[] = [];
	for (let row = 1; row <= SHEET_GRID.rows; row++) {
		texts.push(String(row));
		for (const column of SHEET_GRID.columns) texts.push(cells[`${column}${row}`] ?? '');
	}
	return sheetDigest(texts);
}

async function visibleSheet(page: Page): Promise<string> {
	return sheetDigest(await page.getByTestId('supply-sheet').locator('tbody td').allInnerTexts());
}

interface LongTask {
	start: number;
	duration: number;
}

function longTasks(page: Page): Promise<LongTask[]> {
	return page.evaluate(
		() =>
			new Promise<Array<{ start: number; duration: number }>>((done) => {
				const found: Array<{ start: number; duration: number }> = [];
				const observer = new PerformanceObserver((list) => {
					for (const entry of list.getEntries()) found.push({ start: entry.startTime, duration: entry.duration });
				});
				observer.observe({ type: 'longtask', buffered: true });
				setTimeout(() => {
					observer.disconnect();
					done(found);
				}, 50);
			}),
	);
}

function within(tasks: LongTask[], from: number, to: number) {
	const inside = tasks.filter((task) => task.start + task.duration > from && task.start < to);
	return {
		longTasks: inside.length,
		longExcessMs: inside.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0),
	};
}

export async function deskTask(task: DeskTask): Promise<{ record: TaskRecord; problems: string[] }> {
	const { page } = task;
	const problems: string[] = [];
	const windows: Array<{ name: string; from: number; to: number; work: WorkReading }> = [];
	const activations: Record<string, ActivationReading> = {};
	const idle: Record<string, IdleWindowReading> = {};
	const moments: Record<string, number> = {};
	const digests: Record<string, string> = {};

	const serverStart = await task.server();
	task.mark('startup');
	const beforeNavigation = await task.metrics();
	if (task.navigate === 'goto') await page.goto(task.url, { waitUntil: 'commit' });
	else await page.reload({ waitUntil: 'commit' });
	await shellReady(page);
	const atShell = await task.metrics();
	const startupWork = work(beforeNavigation, atShell);
	await sleep(2000);

	const activate = async (name: string, unitPrefix: string, needsMount: boolean, action: () => Promise<void>) => {
		const seq = (await supplyLog(page)).length;
		task.mark(name);
		const before = await task.metrics();
		await action();
		await awaitEvent(page, unitPrefix, seq, needsMount);
		await twoFrames(page);
		const after = await task.metrics();
		const events = (await supplyLog(page)).filter((event) => event.seq > seq && event.unit.id.startsWith(unitPrefix));
		const requested = events.find((event) => event.type === 'requested');
		const mounted = needsMount ? events.find((event) => event.type === 'mounted') : events[0];
		const shown = events.find((event) => event.type === 'shown' && (!mounted || event.seq >= mounted.seq));
		const from = requested?.at ?? events[0]?.at ?? 0;
		const to = shown?.at ?? from;
		if (requested) moments[`requested:${name}`] = requested.at;
		moments[`ready:${name}`] = to;
		windows.push({ name, from, to, work: work(before, after) });
		activations[name] = {
			latencyMs: requested ? to - from : null,
			longTasks: 0,
			longExcessMs: 0,
			...work(before, after),
		};
		if (needsMount && !requested) problems.push(`X2 no requested event for ${name}`);
	};

	const rest = async (name: 'S1' | 'S8' | 'S10', capture = false) => {
		task.mark(name);
		const server = await task.server();
		const earlier = task.idleReading ? await task.idleReading() : null;
		if (capture && task.captureStacks) await task.captureStacks(true);
		const before = await task.metrics();
		await sleep(task.idleMs[name]);
		const after = await task.metrics();
		const reading = task.idleReading ? await task.idleReading() : null;
		if (capture && task.captureStacks) await task.captureStacks(false);
		const serverAfter = await task.server();
		idle[name] = {
			ms: task.idleMs[name],
			...work(before, after),
			timersCreated: reading && earlier ? reading.timersCreated - earlier.timersCreated : null,
			timerFires: reading && earlier ? reading.timerFires - earlier.timerFires : null,
			frames: reading && earlier ? reading.frames - earlier.frames : null,
			observerCallbacks: reading && earlier ? reading.observerCallbacks - earlier.observerCallbacks : null,
			serverFiles: server && serverAfter ? serverAfter.files - server.files : null,
			serverFunctions: server && serverAfter ? serverAfter.functions - server.functions : null,
		};
		return reading;
	};

	await rest('S1');

	task.mark('S2');
	const aria = await catalogBar(page).ariaSnapshot();
	const declared = (await supplyLog(page))
		.filter((event) => event.type === 'declared')
		.map((event) => ({
			id: event.unit.id,
			label: String(event.detail.label),
			via: event.detail.discoverableVia as string[],
		}));

	await activate('P1', 'panel:sheet:', true, async () => {
		await catalogButton(page, SHEET).focus();
		await page.keyboard.press('Enter');
	});
	const toolButton = page
		.getByRole('toolbar', { name: `${SHEET} commands` })
		.getByRole('button', { name: 'Column summary' });
	const toolShownBeforeItsCode =
		(await toolButton.isVisible()) &&
		!(await supplyLog(page)).some(
			(event) => event.unit.id === 'code:column-summary-tool' && event.type === 'code-started',
		);

	task.mark('S4');
	await editCell(page, 1, 1, '5');

	await activate('T1', 'tool:column-summary:', true, () => toolButton.click());
	task.mark('S5-apply');
	const savedBeforeTool = await savedEdits(page);
	await page.getByTestId('column-summary').getByRole('button', { name: 'Insert summary' }).click();
	await page.getByTestId('column-summary').getByRole('status').waitFor(WAIT);
	await untilSaved(page, savedBeforeTool).catch(() => {});

	await activate('P2', 'panel:document:', true, () => catalogButton(page, NOTES).click());
	task.mark('S6-edit');
	const opening = activations.P2;
	await notesPreview(page).waitFor(WAIT);
	const previewReady = (await supplyLog(page)).find(
		(event) =>
			event.type === 'acquired' &&
			event.detail.dependency === 'code:notes-preview' &&
			event.at >= (moments['requested:P2'] ?? 0),
	);
	moments['complete:P2'] = Math.max(moments['ready:P2'], previewReady?.at ?? 0);
	if (opening.latencyMs !== null)
		activations['P2-complete'] = { ...opening, latencyMs: moments['complete:P2'] - moments['requested:P2'] };
	const savedBeforeNotes = await savedEdits(page);
	await page.getByRole('textbox', { name: 'Notes source' }).fill(NOTES_TEXT);
	await page
		.getByRole('region', { name: 'Notes preview' })
		.getByRole('heading', { name: 'Edited notes' })
		.waitFor(WAIT);
	await untilSaved(page, savedBeforeNotes).catch(() => {});
	digests.notesAtS6 = await page.getByRole('textbox', { name: 'Notes source' }).inputValue();

	await activate('P1-back', 'panel:sheet:', false, () => showPanel(page, SHEET));
	digests.S7 = await visibleSheet(page);

	task.mark('S8');
	const sheetUnit = (await supplyLog(page)).findLast((event) => event.unit.id.startsWith('panel:sheet:'))?.unit.id;
	await closeShownPanel(page, SHEET);
	await page.getByTestId('supply-sheet').waitFor({ state: 'detached', ...WAIT });
	await twoFrames(page);
	const reading = await rest('S8', true);
	const closedPanelStacks = reading?.stacks ?? null;
	const own = (await supplyLog(page)).filter((event) => event.unit.id === sheetUnit);
	const last = own.findLast((event) => event.type === 'disposed');
	const disposed: TaskRecord['disposed'] = {
		openWork: typeof last?.detail.openWork === 'number' ? last.detail.openWork : null,
		workAfterDispose: own.filter((event) => event.type === 'work-started' && event.seq > (last?.seq ?? Infinity))
			.length,
		started: own.filter((event) => event.type === 'work-started').length,
		stopped: own.filter((event) => event.type === 'work-stopped').length,
	};
	await activate('P1-repeat', 'panel:sheet:', true, () => catalogButton(page, SHEET).click());
	await activate('T1-repeat', 'tool:column-summary:', true, () => toolButton.click());
	digests.S9 = await visibleSheet(page);

	await rest('S10');
	task.mark('after');
	const heapKb = task.heap ? await task.heap() : null;
	const tasks = await longTasks(page);
	for (const window of windows) Object.assign(activations[window.name], within(tasks, window.from, window.to));

	const log = await supplyLog(page);
	const shell = log.find((event) => event.unit.id === 'catalog' && event.type === 'mounted');
	moments.shellReady = shell?.at ?? Number.NaN;
	moments.fcp = await page.evaluate(
		() =>
			performance.getEntriesByType('paint').find((entry) => entry.name === 'first-contentful-paint')?.startTime ?? -1,
	);
	const serverEnd = await task.server();

	await showPanel(page, NOTES);
	digests.notesAtEnd = await page.getByRole('textbox', { name: 'Notes source' }).inputValue();

	return {
		record: {
			moments,
			startup: { latencyMs: moments.shellReady, ...startupWork, ...within(tasks, 0, moments.shellReady) },
			activations,
			idle,
			closedPanelStacks,
			catalog: { aria, declared, toolShownBeforeItsCode },
			digests,
			disposed,
			heapKb,
			server: {
				session:
					serverStart && serverEnd
						? { files: serverEnd.files - serverStart.files, functions: serverEnd.functions - serverStart.functions }
						: null,
			},
		},
		problems,
	};
}

interface NetworkView {
	requests: RecordedRequest[];
	window: string;
}

async function openShell(page: Page, url: string) {
	await page.goto(url, { waitUntil: 'commit' });
	await shellReady(page);
}

async function openSheetAndEdit(page: Page) {
	await catalogButton(page, SHEET).click();
	await page.getByTestId('supply-sheet').waitFor(WAIT);
	await editCell(page, 1, 1, '5');
}

const typesOf = (log: SupplyEvent[], prefix: string) =>
	log.filter((event) => event.unit.id.startsWith(prefix)).map((event) => event.type);

export async function failureTask(page: Page, url: string, network: NetworkView) {
	let navigations = 0;
	page.on('framenavigated', (frame) => {
		if (frame === page.mainFrame()) navigations += 1;
	});
	await openShell(page, url);
	await openSheetAndEdit(page);
	let armed = true;
	let aborted = 0;
	await page.route(
		(target) => target.pathname.endsWith('.js'),
		(route) => {
			if (!armed) return route.fallback();
			aborted += 1;
			return route.abort();
		},
	);
	network.window = 'failure';
	const navigationsBefore = navigations;
	await catalogButton(page, NOTES).click();
	const error = page.getByText(`Could not load ${NOTES}`);
	const opened = notesPreview(page);
	await Promise.race([error.waitFor(WAIT), opened.waitFor(WAIT)]);
	const errorShown = await error.isVisible();
	const editorShownWithError = errorShown && (await page.getByRole('textbox', { name: 'Notes source' }).isVisible());
	armed = false;
	let retryOpened: boolean | null = null;
	if (errorShown) {
		network.window = 'retry';
		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		await opened.waitFor(WAIT);
		retryOpened = await opened.isVisible();
	}
	await showPanel(page, SHEET);
	const log = await supplyLog(page);
	return {
		aborted,
		errorShown,
		editorShownWithError,
		retryOpened,
		reloads: navigations - navigationsBefore,
		sheetEditKept: (await sheetCell(page, 1, 1).innerText()) === '5',
		notesEvents: typesOf(log, 'panel:document:'),
		notesMounts: typesOf(log, 'panel:document:').filter((type) => type === 'mounted').length,
		retryRequests: network.requests.filter((request) => request.window === 'retry' && request.kind === 'script').length,
	};
}

export async function rapidSwitchTask(page: Page, url: string, network: NetworkView) {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
	await openShell(page, url);
	network.window = 'overlap';
	const barName = phone(page) ? 'Desk panels' : 'Activity bar';
	await page.evaluate(
		([bar, first, second]) => {
			const toolbar = [...document.querySelectorAll('[role="toolbar"]')].find(
				(element) => element.getAttribute('aria-label') === bar,
			);
			const press = (label: string) =>
				[...(toolbar?.querySelectorAll('button') ?? [])]
					.find((button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label)
					?.click();
			press(first);
			press(second);
		},
		[barName, SHEET, NOTES] as const,
	);
	await untilMounted(page, 'panel:sheet:');
	await untilMounted(page, 'panel:document:');
	network.window = 'switching';
	const before = (await supplyLog(page)).length;
	const switchMs = await page.evaluate(
		async ([bar, onPhone, first, second]) => {
			const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
			const target = (label: string) => {
				if (onPhone) {
					const toolbar = [...document.querySelectorAll('[role="toolbar"]')].find(
						(element) => element.getAttribute('aria-label') === bar,
					);
					return [...(toolbar?.querySelectorAll('button') ?? [])].find(
						(button) => (button.getAttribute('aria-label') ?? '') === label,
					);
				}
				return [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
					(tab) => tab.textContent?.trim() === label,
				);
			};
			const start = performance.now();
			for (let turn = 0; turn < 20; turn += 1) {
				const element = target(turn % 2 === 0 ? first : second);
				if (onPhone) element?.click();
				else element?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
				element?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
				await frame();
			}
			await frame();
			return performance.now() - start;
		},
		[barName, phone(page), SHEET, NOTES] as const,
	);
	await sleep(500);
	const log = await supplyLog(page);
	const after = log.filter((event) => event.seq > before);
	const scripts = network.requests.filter((request) => request.kind === 'script').map((request) => request.path);
	const settles = log.filter((event) => event.type === 'code-settled' && event.detail.cache === 'network');
	const perUnit = new Map<string, number>();
	for (const event of settles) perUnit.set(event.unit.id, (perUnit.get(event.unit.id) ?? 0) + 1);
	return {
		switchMs,
		sheetShown: after.filter((event) => event.unit.id.startsWith('panel:sheet:') && event.type === 'shown').length,
		sheetHidden: after.filter((event) => event.unit.id.startsWith('panel:sheet:') && event.type === 'hidden').length,
		notesShown: after.filter((event) => event.unit.id.startsWith('panel:document:') && event.type === 'shown').length,
		notesHidden: after.filter((event) => event.unit.id.startsWith('panel:document:') && event.type === 'hidden').length,
		mounts: log.filter((event) => event.unit.kind === 'panel' && event.type === 'mounted').length,
		duplicateScripts: scripts.length - new Set(scripts).size,
		repeatedNetworkSettles: [...perUnit.values()].filter((count) => count > 1).length,
		requestsWhileSwitching: network.requests.filter((request) => request.window === 'switching').length,
		sheetVisibleAtEnd: await page.getByTestId('supply-sheet').isVisible(),
		pageErrors: errors,
	};
}

export async function closeBeforeArrival(page: Page, url: string) {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
	await openShell(page, url);
	let slow = true;
	await page.route(
		(target) => target.pathname.endsWith('.js'),
		async (route) => {
			if (slow) await sleep(800);
			await route.fallback();
		},
	);
	await catalogButton(page, NOTES).click();
	const loading = await page
		.getByText(/^Loading Notes( preview)?…$/)
		.waitFor({ timeout: 400 })
		.then(
			() => true,
			() => false,
		);
	await closeShownPanel(page, NOTES);
	await sleep(2500);
	slow = false;
	const first = await supplyLog(page);
	const unit = first.find((event) => event.unit.id.startsWith('panel:document:'))?.unit.id ?? '';
	await catalogButton(page, NOTES).click();
	await notesPreview(page).waitFor(WAIT);
	const log = await supplyLog(page);
	const settles = log.filter(
		(event) =>
			['code:document-panel', 'code:notes-preview'].includes(event.unit.id) &&
			event.type === 'code-settled' &&
			event.detail.outcome === 'ok',
	);
	return {
		closedWhileLoading: loading,
		firstInstanceEvents: first.filter((event) => event.unit.id === unit).map((event) => event.type),
		openWorkLeft:
			first.filter((event) => event.unit.id === unit && event.type === 'work-started').length -
			first.filter((event) => event.unit.id === unit && event.type === 'work-stopped').length,
		reopened: await page.getByTestId('supply-document').isVisible(),
		codeSettles: settles.map((event) => `${event.unit.id.slice(5)} ${event.detail.cache}`),
		pageErrors: errors,
	};
}

async function stateAtOpen(page: Page) {
	await catalogButton(page, SHEET).click();
	await page.getByTestId('supply-sheet').waitFor(WAIT);
	const sheet = await visibleSheet(page);
	await catalogButton(page, NOTES).click();
	const notes = await page.getByRole('textbox', { name: 'Notes source' }).inputValue();
	return { sheet, notes };
}

export async function restoredStateTask(
	page: Page,
	url: string,
	relaunch: () => Promise<{ page: Page; network: NetworkView }>,
) {
	await openShell(page, url);
	await openSheetAndEdit(page);
	await page
		.getByRole('toolbar', { name: `${SHEET} commands` })
		.getByRole('button', { name: 'Column summary' })
		.click();
	const savedBeforeTool = await savedEdits(page);
	await page.getByTestId('column-summary').getByRole('button', { name: 'Insert summary' }).click();
	await untilSaved(page, savedBeforeTool);
	await catalogButton(page, NOTES).click();
	const savedBeforeNotes = await savedEdits(page);
	await page.getByRole('textbox', { name: 'Notes source' }).fill(NOTES_TEXT);
	await untilSaved(page, savedBeforeNotes);
	await openShell(page, url);
	const afterReload = await stateAtOpen(page);
	const next = await relaunch();
	await openShell(next.page, url);
	const afterRelaunch = await stateAtOpen(next.page);
	return {
		sheetAfterReload: afterReload.sheet,
		notesAfterReload: afterReload.notes,
		sheetAfterRelaunch: afterRelaunch.sheet,
		notesAfterRelaunch: afterRelaunch.notes,
	};
}

export async function offlineUnloadedTask(
	page: Page,
	url: string,
	relaunch: () => Promise<{ page: Page; network: NetworkView }>,
	stopServer: () => Promise<void>,
) {
	await openShell(page, url);
	await openSheetAndEdit(page);
	await page
		.getByRole('toolbar', { name: `${SHEET} commands` })
		.getByRole('button', { name: 'Column summary' })
		.click();
	await page.getByTestId('column-summary').waitFor(WAIT);
	await sleep(1500);
	const next = await relaunch();
	await openShell(next.page, url);
	await sleep(1000);
	await stopServer();
	await next.page.context().setOffline(true);
	next.network.window = 'offline';
	await catalogButton(next.page, SHEET).click();
	const sheetOpened = await next.page
		.getByTestId('supply-sheet')
		.waitFor({ timeout: 15_000 })
		.then(
			() => true,
			() => false,
		);
	const editKept = sheetOpened && (await sheetCell(next.page, 1, 1).innerText()) === '5';
	let toolOpened = false;
	if (sheetOpened) {
		await next.page
			.getByRole('toolbar', { name: `${SHEET} commands` })
			.getByRole('button', { name: 'Column summary' })
			.click();
		toolOpened = await next.page
			.getByTestId('column-summary')
			.waitFor({ timeout: 15_000 })
			.then(
				() => true,
				() => false,
			);
	}
	await catalogButton(next.page, NOTES).click();
	const error = next.page.getByText(`Could not load ${NOTES}`);
	const opened = notesPreview(next.page);
	await Promise.race([error.waitFor({ timeout: 15_000 }), opened.waitFor({ timeout: 15_000 })]).catch(() => {});
	const log = await supplyLog(next.page);
	const failed = log.find(
		(event) => /^(panel:document:|code:notes-preview)/.test(event.unit.id) && event.type === 'failed',
	);
	const result = {
		sheetOpened,
		editKept,
		toolOpened,
		notesErrorShown: await error.isVisible(),
		notesOpened: await opened.isVisible(),
		notesEditorOpened: await next.page.getByRole('textbox', { name: 'Notes source' }).isVisible(),
		notesFailureReason: failed ? String(failed.detail.reason) : null,
		failedOnline: failed ? failed.detail.online : null,
		offlineRequests: next.network.requests
			.filter((request) => request.window === 'offline')
			.map((request) => `${request.kind} ${request.disposition}`),
		navigationOffline: '',
	};
	await next.page.reload({ waitUntil: 'load' }).catch(() => {});
	await sleep(1000);
	result.navigationOffline = await next.page
		.locator('h1')
		.first()
		.innerText({ timeout: 3000 })
		.catch(() => 'no page');
	await next.page.context().setOffline(false);
	return result;
}

export async function staleBuildTask(page: Page, url: string, deployNewBuild: () => Promise<void>) {
	let navigations = 0;
	page.on('framenavigated', (frame) => {
		if (frame === page.mainFrame()) navigations += 1;
	});
	await openShell(page, url);
	await openSheetAndEdit(page);
	await sleep(1500);
	await deployNewBuild();
	const before = navigations;
	await catalogButton(page, NOTES).click();
	const error = page.getByText(`Could not load ${NOTES}`);
	const opened = notesPreview(page);
	await Promise.race([error.waitFor({ timeout: 20_000 }), opened.waitFor({ timeout: 20_000 })]).catch(() => {});
	const errorShown = await error.isVisible();
	const heading = () =>
		page
			.getByRole('region', { name: 'Notes preview' })
			.getByRole('heading')
			.first()
			.innerText({ timeout: 5000 })
			.catch(() => '');
	const result = {
		errorShown,
		openedOnOldPage: await opened.isVisible(),
		headingOnOldPage: errorShown ? '' : await heading(),
		retryFailedAgain: false,
		reloadOffered: false,
		reloadsByItself: navigations - before,
		openedAfterReload: false,
		headingAfterReload: '',
		sheetEditKeptAfterReload: false,
	};
	if (errorShown) {
		await page.getByRole('button', { name: 'Retry', exact: true }).click();
		const reload = notesPreview(page).or(page.locator('[data-supply-unit] button', { hasText: 'Reload page' }));
		await reload
			.first()
			.waitFor({ timeout: 20_000 })
			.catch(() => {});
		result.retryFailedAgain = await error.isVisible();
		const offer = page.locator('[data-supply-unit]').getByRole('button', { name: 'Reload page' });
		result.reloadOffered = await offer.isVisible();
		if (result.reloadOffered) await offer.click();
	} else {
		await page.reload({ waitUntil: 'commit' });
	}
	await shellReady(page);
	await catalogButton(page, NOTES).click();
	result.openedAfterReload = await opened.waitFor({ timeout: 20_000 }).then(
		() => true,
		() => false,
	);
	result.headingAfterReload = await heading();
	await catalogButton(page, SHEET).click();
	await page.getByTestId('supply-sheet').waitFor(WAIT);
	result.sheetEditKeptAfterReload = (await sheetCell(page, 1, 1).innerText()) === '5';
	return result;
}
