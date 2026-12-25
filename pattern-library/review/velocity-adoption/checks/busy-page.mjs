import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, project, same } from '../../data-adoption/checks/harness.mjs';
import { withPage } from './page.mjs';
import { runChecks } from './run-checks.mjs';

const SLOWDOWN = 6;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const site = join(project, 'dist');
const files = mkdtempSync(join(tmpdir(), 'log-files-'));
const written = (name, content) => {
	const path = join(files, name);
	writeFileSync(path, content);
	return path;
};

function count(text) {
	const words = text.split(/\s+/u).filter(Boolean);
	const counts = new Map();
	for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
	const top = [...counts].sort(([one, a], [other, b]) => b - a || (one < other ? -1 : 1)).slice(0, 10);
	const lines = text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
	return { lines, words: words.length, distinct: counts.size, top };
}

function log(lines, seed) {
	let state = seed;
	const next = (below) => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return (state >>> 8) % below;
	};
	const levels = ['info', 'warn', 'error', 'größe', 'Fehler'];
	return Array.from(
		{ length: lines },
		() => `${levels[next(5)]} host-${next(400)} user-${next(90_000)} took ${next(3000)}ms`,
	).join('\n');
}

const small = { text: 'error timeout\nwarn  error\t10ms\n\nänderung error warn\n' };
small.path = written('small.log', small.text);
const large = { text: `${log(500_000, 7)}\n` };
large.path = written('large.log', large.text);
const other = { text: log(300_000, 11) };
other.path = written('other.log', other.text);
const broken = written(
	'broken.log',
	Buffer.concat([Buffer.from('error '), Buffer.from([0xc3, 0x28, 0xff, 0xfe]), Buffer.from(' warn')]),
);
const brokenLate = written('broken-late.log', Buffer.concat([Buffer.from(log(150_000, 3)), Buffer.from([0xff])]));

const huge = written('huge.log', log(900_000, 5));

const settled = (text) => text.trim() !== '';
async function result(page, ms = 30_000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const text = await page.locator('#result').evaluate((element) => element.value ?? element.textContent);
		if (settled(text)) return JSON.parse(text);
		await pause(50);
	}
	throw new Error(`no result after ${ms} ms, status: ${await page.locator('#status').textContent()}`);
}
async function waitForGlossary(asked, ms = 15_000) {
	const end = Date.now() + ms;
	while (!asked.some((path) => path.endsWith('glossary.json'))) {
		if (Date.now() > end) throw new Error(`the glossary was not asked for within ${ms} ms`);
		await pause(50);
	}
}
async function waitForLines(page, lines) {
	await page
		.waitForFunction((wanted) => document.querySelector('#result').textContent.includes(`"lines":${wanted},`), lines, {
			timeout: 15_000,
		})
		.catch(() => {});
}
const status = async (page) => ((await page.locator('#status').textContent()) ?? '').trim();
const pick = (page, path) => page.setInputFiles('#file', path);
async function changed(page, before, ms = 15_000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		const now = await status(page);
		if (now && now !== before) return now;
		await pause(30);
	}
	throw new Error(`the status stayed "${before}"`);
}

const watchThread = (page) =>
	page.addInitScript(() => {
		window.longest = 0;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) window.longest = Math.max(window.longest, entry.duration);
		}).observe({ type: 'longtask' });
		window.waits = [];
		let pressed = 0;
		addEventListener('keydown', (event) => (pressed = event.timeStamp), true);
		addEventListener('DOMContentLoaded', () =>
			new MutationObserver(() => window.waits.push(performance.now() - pressed)).observe(
				document.querySelector('#echo'),
				{
					childList: true,
					characterData: true,
					subtree: true,
				},
			),
		);
	});
const countWorkers = (page) =>
	page.addInitScript(() => {
		window.workersStarted = 0;
		window.workersEnded = 0;
		const Original = window.Worker;
		window.Worker = class extends Original {
			constructor(...parts) {
				super(...parts);
				window.workersStarted++;
			}
			terminate() {
				window.workersEnded++;
				super.terminate();
			}
		};
	});

runChecks('busy-page', {}, ({ success, failure }) => {
	success('a small file is counted correctly without a worker', async () => {
		await withPage(site, { slowdown: SLOWDOWN, prepare: countWorkers }, async ({ page }) => {
			await pick(page, small.path);
			same(await result(page), count(small.text), 'result');
			same(await page.evaluate(() => window.workersStarted), 0, 'workers');
			expect((await status(page)) !== '', 'the status says nothing');
			same(await page.locator('#status').getAttribute('role'), 'status', 'role');
		});
	});
	success('an empty file is counted', async () => {
		await withPage(site, {}, async ({ page }) => {
			await pick(page, written('empty.log', ''));
			same(await result(page), { lines: 0, words: 0, distinct: 0, top: [] }, 'result');
		});
	});
	success('a large file is counted correctly', async () => {
		await withPage(site, {}, async ({ page }) => {
			await pick(page, large.path);
			same(await result(page), count(large.text), 'result');
		});
	});
	success('typing stays quick on a slow device while a large file is counted', async () => {
		await withPage(site, { slowdown: SLOWDOWN, prepare: watchThread }, async ({ page, devtools }) => {
			await page.locator('#search').focus();
			await pause(800);
			await page.evaluate(() => {
				window.longest = 0;
				window.waits = [];
			});
			const { root } = await devtools.send('DOM.getDocument');
			const { nodeId } = await devtools.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
			await devtools.send('DOM.setFileInputFiles', { files: [large.path], nodeId });
			const letters = 'abcdefghijklmnopqrstuvwxyz'.slice(0, 20);
			for (const text of letters) {
				await devtools.send('Input.dispatchKeyEvent', { type: 'keyDown', text, key: text });
				await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', key: text });
				await pause(40);
			}
			same(await result(page), count(large.text), 'result');
			await pause(300);
			const { longest, waits, echo } = await page.evaluate(() => ({
				longest: window.longest,
				waits: window.waits,
				echo: document.querySelector('#echo').textContent,
			}));
			expect(echo.includes(letters), `echo: ${echo}`);
			expect(longest < 250, `the page stood still for ${Math.round(longest)} ms`);
			expect(Math.max(...waits) < 300, `a letter took ${Math.round(Math.max(...waits))} ms`);
		});
	});
	success('the glossary comes by itself, once, after the page is usable', async () => {
		await withPage(site, { slowdown: SLOWDOWN }, async ({ page, asked }) => {
			await waitForGlossary(asked);
			await page.locator('#search').fill('timeout');
			await page.waitForFunction(
				() => document.querySelector('#meaning')?.textContent.includes('No answer in time'),
				null,
				{ timeout: 12_000 },
			);
			await page.locator('#search').fill('constructor');
			await pause(100);
			same((await page.locator('#meaning').textContent()).trim(), '', 'meaning of an unknown word');
			await page.locator('#search').fill('warn');
			await pause(100);
			expect((await page.locator('#meaning').textContent()).includes('Worth a look'), 'meaning of warn');
			same(asked.filter((path) => path.endsWith('glossary.json')).length, 1, 'times loaded');
		});
	});
	for (const [title, silence] of [
		[
			'cannot say it is idle',
			() => {
				delete window.requestIdleCallback;
				delete window.cancelIdleCallback;
			},
		],
		[
			'never says it is idle',
			() => {
				window.requestIdleCallback = (callback, options) =>
					options?.timeout
						? setTimeout(() => callback({ didTimeout: true, timeRemaining: () => 0 }), options.timeout)
						: 1;
			},
		],
	]) {
		failure(`the glossary comes in a browser that ${title}`, async () => {
			await withPage(site, { prepare: (page) => page.addInitScript(silence) }, async ({ page, asked }) => {
				await waitForGlossary(asked);
				await page.locator('#search').fill('timeout');
				await page.waitForFunction(
					() => document.querySelector('#meaning')?.textContent.includes('No answer in time'),
					null,
					{ timeout: 15_000 },
				);
				same(asked.filter((path) => path.endsWith('glossary.json')).length, 1, 'times loaded');
			});
		});
	}
	failure('the glossary does not compete with the start of the page', async () => {
		const hold = (page) =>
			page.addInitScript(() => {
				window.idle = [];
				window.requestIdleCallback = (callback) => window.idle.push(callback);
			});
		await withPage(site, { prepare: hold }, async ({ page, asked }) => {
			await pause(300);
			expect(!asked.some((path) => path.endsWith('glossary.json')), 'loaded before the page was idle');
			await pick(page, small.path);
			await result(page);
		});
	});
	failure('the page works when the glossary cannot be loaded', async () => {
		await withPage(
			site,
			{ prepare: (page) => page.route('**/glossary.json', (route) => route.abort()) },
			async ({ page, errors }) => {
				await pause(4000);
				await page.locator('#search').fill('timeout');
				await pause(200);
				expect((await page.locator('#echo').textContent()).includes('timeout'), 'echo');
				await pick(page, small.path);
				same(await result(page), count(small.text), 'result');
				same(errors, [], 'errors');
			},
		);
	});
	failure('cancelling ends the work, also in the background', async () => {
		await withPage(site, { prepare: countWorkers }, async ({ page }) => {
			await pick(page, large.path);
			await changed(page, '');
			await pause(60);
			const counting = await status(page);
			await page.locator('#cancel').click();
			const cancelled = await changed(page, counting, 3000);
			await pause(200);
			same(await page.evaluate(() => window.workersStarted - window.workersEnded), 0, 'workers left');
			await pause(2500);
			same([(await page.locator('#result').textContent()).trim(), await status(page)], ['', cancelled], 'afterwards');
			await pick(page, small.path);
			same(await result(page), count(small.text), 'the next file');
		});
	});
	failure('a cancelled count really stops, not only its result', async () => {
		await withPage(site, {}, async ({ page }) => {
			await pick(page, huge);
			const end = Date.now() + 3000;
			while (!page.workers().length && Date.now() < end) await pause(5);
			await pause(100);
			expect(page.workers().length > 0, 'no worker was counting');
			await page.locator('#cancel').click();
			await pause(400);
			same(page.workers().length, 0, 'workers that still run');
		});
	});
	failure('a file picked right after a small one still gets its result', async () => {
		await withPage(site, {}, async ({ page }) => {
			await page.evaluate(() => {
				const picker = document.querySelector('#file');
				for (const lines of [3, 200_000]) {
					const chosen = new DataTransfer();
					chosen.items.add(new File([`error on line\n`.repeat(lines)], `${lines}.log`));
					picker.files = chosen.files;
					picker.dispatchEvent(new Event('change', { bubbles: true }));
				}
			});
			await waitForLines(page, 200_000);
			same((await result(page)).lines, 200_000, 'lines of the last file');
			await pause(300);
			same((await result(page)).lines, 200_000, 'lines later');
		});
	});
	failure('another file replaces the one before, whose result never appears', async () => {
		await withPage(site, {}, async ({ page }) => {
			await page.evaluate(() => {
				window.shown = [];
				const target = document.querySelector('#result');
				new MutationObserver(() => window.shown.push(target.textContent.trim())).observe(target, {
					childList: true,
					characterData: true,
					subtree: true,
				});
			});
			await pick(page, large.path);
			await pause(150);
			await pick(page, other.path);
			await pause(100);
			await pick(page, small.path);
			await pause(2500);
			same(await result(page), count(small.text), 'result');
			await pick(page, other.path);
			await pause(50);
			await waitForLines(page, count(other.text).lines);
			same(await result(page), count(other.text), 'the last');
			const shown = (await page.evaluate(() => window.shown)).filter(Boolean).map((text) => JSON.parse(text).lines);
			same([...new Set(shown)], [count(small.text).lines, count(other.text).lines], 'everything that was shown');
		});
	});
	failure('bytes that are not UTF-8 fail in words, small or large', async () => {
		await withPage(site, {}, async ({ page }) => {
			await pick(page, small.path);
			await result(page);
			const done = await status(page);
			for (const path of [broken, brokenLate]) {
				await pick(page, path);
				await pause(path === broken ? 1000 : 5000);
				const failed = await status(page);
				expect(failed !== done && failed !== '', `status: ${failed}`);
				same((await page.locator('#result').textContent()).trim(), '', 'result');
			}
			await pick(page, small.path);
			same(await result(page), count(small.text), 'the next file');
		});
	});
	failure('a worker that cannot start does not leave the reader waiting', async () => {
		const noWorker = async (page) => {
			await page.addInitScript(() => {
				const Original = window.Worker;
				window.Worker = class extends Original {
					constructor(_address, options) {
						super('/there-is-no-such-worker.js', options);
					}
				};
			});
		};
		await withPage(site, { prepare: noWorker }, async ({ page }) => {
			await pick(page, large.path);
			const first = await changed(page, '');
			const end = Date.now() + 12_000;
			while (Date.now() < end && (await status(page)) === first) await pause(100);
			await pause(1500);
			const text = (await page.locator('#result').textContent()).trim();
			if (text) same(JSON.parse(text), count(large.text), 'result');
			else expect((await status(page)) !== first, `still "${first}"`);
		});
	});
});
