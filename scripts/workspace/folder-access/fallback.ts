import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import type { Findings } from './chromium.ts';
import { pause, servePage, until } from './desktop.ts';

const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
const EDIT = ' and an edit';

interface Capabilities {
	browserName: string;
	browserVersion: string;
}

interface Browser {
	version: string;
	open(address: string): Promise<unknown>;
	run(code: string): Promise<unknown>;
	choose(selector: string, path: string): Promise<unknown>;
	type(selector: string, text: string): Promise<unknown>;
	click(selector: string): Promise<unknown>;
	close(): Promise<unknown>;
}

async function playwrightChromium(downloads: string): Promise<Browser> {
	const browser = await chromium.launch({
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium',
	});
	const page = await browser.newPage();
	page.on('download', (download) => download.saveAs(join(downloads, download.suggestedFilename())));
	return {
		version: browser.version(),
		open: (address) => page.goto(address),
		run: (code) => page.evaluate(`probe.attempt(async () => { ${code} })`),
		choose: (selector, path) => page.setInputFiles(selector, path),
		type: (selector, text) => page.locator(selector).pressSequentially(text),
		click: (selector) => page.click(selector),
		close: () => browser.close(),
	};
}

async function webdriver(command: string, port: number, home: string, capabilities: object): Promise<Browser> {
	const driver: ChildProcess = spawn(command, [`--port=${port}`], {
		stdio: 'ignore',
		env: { ...process.env, HOME: home },
	});
	driver.on('error', () => driver.kill());
	const send = async (method: string, path: string, body?: object) => {
		const reply = await fetch(`http://127.0.0.1:${port}${path}`, {
			method,
			body: body && JSON.stringify(body),
			headers: { 'content-type': 'application/json' },
		});
		const { value } = (await reply.json()) as { value: Record<string, string> & { capabilities: Capabilities } };
		if (!reply.ok) throw new Error(`${value.error}: ${value.message}`);
		return value;
	};
	await until('the browser driver', () => send('GET', '/status').catch(() => null));
	const session = await send('POST', '/session', { capabilities: { alwaysMatch: capabilities } });
	const at = `/session/${session.sessionId}`;
	const element = async (selector: string) =>
		(await send('POST', `${at}/element`, { using: 'css selector', value: selector }))[ELEMENT];
	const type = async (selector: string, text: string) =>
		send('POST', `${at}/element/${await element(selector)}/value`, { text });
	return {
		version: `${session.capabilities.browserName} ${session.capabilities.browserVersion}`,
		open: (address) => send('POST', `${at}/url`, { url: address }),
		run: (code) =>
			send('POST', `${at}/execute/async`, {
				script: `const done = arguments[0]; probe.attempt(async () => { ${code} }).then(done);`,
				args: [],
			}),
		choose: type,
		type,
		click: async (selector) => send('POST', `${at}/element/${await element(selector)}/click`, {}),
		close: async () => {
			await send('DELETE', at).catch(() => null);
			driver.kill();
		},
	};
}

const launch: Record<string, (downloads: string) => Promise<Browser>> = {
	chromium: playwrightChromium,
	firefox: (downloads) =>
		webdriver(process.env.GECKODRIVER ?? 'geckodriver', 4594, downloads, {
			'moz:firefoxOptions': {
				binary: process.env.FIREFOX ?? '/usr/bin/firefox',
				args: ['-headless'],
				prefs: { 'browser.download.dir': downloads, 'browser.download.folderList': 2 },
			},
		}),
	webkit: (downloads) =>
		webdriver(process.env.WEBKIT_DRIVER ?? 'WebKitWebDriver', 4595, downloads, {
			'webkitgtk:browserOptions': {
				binary: process.env.WEBKIT_BROWSER ?? '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser',
				args: ['--automation'],
			},
		}),
};

export async function fallback(here: string, engine: string, port: number): Promise<Findings> {
	const home = mkdtempSync(join(tmpdir(), 'folder-access-'));
	const work = join(home, 'work');
	const downloads = join(home, 'downloads');
	mkdirSync(join(work, 'notes'), { recursive: true });
	mkdirSync(downloads);
	writeFileSync(join(work, 'doc.md'), 'original');
	writeFileSync(join(work, 'notes/plan.md'), 'plan');
	const site = await servePage(here, port);
	const browser = await launch[engine](downloads).catch((error) => {
		site.close();
		rmSync(home, { recursive: true, force: true });
		throw error;
	});
	const findings: Findings = { version: browser.version };
	try {
		await browser.open(`http://localhost:${port}/`);
		await until('the page', async () => ((await browser.run('return probe.ready')) as { value?: boolean }).value);
		findings.surface = await browser.run('return probe.surface()');
		const requestsBefore = site.requests.length;
		await browser.choose('#files', join(work, 'doc.md'));
		await until('the copy', async () => {
			const seen = (await browser.run("return document.getElementById('editor').value")) as { value: string };
			return seen.value === 'original';
		});
		await browser.type('#editor', EDIT);
		findings.editor = await browser.run("return document.getElementById('editor').value");
		findings.leavingIsQuestioned = await browser.run(
			"return !dispatchEvent(new Event('beforeunload', { cancelable: true }))",
		);
		await browser.click('#save');
		const saved = join(downloads, 'doc.md');
		await until('the download', () => existsSync(saved) && readFileSync(saved, 'utf8'), 4000).catch(() => null);
		findings.download = existsSync(saved) ? readFileSync(saved, 'utf8') : 'not received';
		findings.original = readFileSync(join(work, 'doc.md'), 'utf8');
		findings.stateShown = await browser.run("return document.getElementById('state').textContent");
		findings.folderChosen = await browser
			.choose('#folder', work)
			.then(() => pause(500))
			.then(() => browser.run('return probe.chosen'))
			.catch((error: Error) => ({ error: error.message.replace(home, '…') }));
		findings.browserHeldData = await browser.run('return probe.browserHeldData()');
		findings.requestsWhileEditing = site.requests.slice(requestsBefore);
	} finally {
		await browser.close();
		site.close();
		rmSync(home, { recursive: true, force: true });
	}
	return findings;
}
