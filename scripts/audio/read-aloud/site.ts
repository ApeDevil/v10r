import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { type Browser, chromium, type Page } from '@playwright/test';

const CHROMIUM = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium';
const SPEECH_TIMEOUT_MS = 90_000;

/** One utterance as the browser reported it; times in milliseconds since 1970. */
export interface Utterance {
	text: string;
	lang: string;
	voiceLang: string;
	startedAt?: number;
	endedAt?: number;
}

export async function serveBuild(port: number): Promise<{ origin: string; close(): void }> {
	if (!existsSync('.vercel/output/config.json'))
		throw new Error('There is no production build. Build it first, as scripts/audio/README.md describes.');
	const server = spawn(
		'node',
		[
			'--experimental-strip-types',
			'--no-warnings',
			'scripts/perf/serve-build-output.ts',
			'--port',
			String(port),
			'--files-only',
		],
		{ stdio: ['ignore', 'pipe', 'inherit'] },
	);
	await new Promise<void>((resolve, reject) => {
		server.stdout.once('data', () => resolve());
		server.once('exit', (status) => reject(new Error(`The build server ended with ${status}. Is port ${port} taken?`)));
	});
	return { origin: `http://localhost:${port}`, close: () => server.kill() };
}

export function openBrowser(env: NodeJS.ProcessEnv): Promise<Browser> {
	return chromium.launch({
		executablePath: existsSync(CHROMIUM) ? CHROMIUM : undefined,
		ignoreDefaultArgs: ['--mute-audio'],
		args: ['--enable-speech-dispatcher', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
		env: env as Record<string, string>,
	});
}

/** A page that notes what the browser's own speech engine is given and when it speaks; the engine itself is not replaced. */
export async function openPage(browser: Browser, origin: string): Promise<Page> {
	const context = await browser.newContext({ baseURL: origin, serviceWorkers: 'block' });
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: origin }]);
	const page = await context.newPage();
	page.setDefaultTimeout(20_000);
	await page.addInitScript(() => {
		const utterances: object[] = [];
		const speak = speechSynthesis.speak.bind(speechSynthesis);
		speechSynthesis.speak = (said) => {
			const noted: Record<string, unknown> = { text: said.text, lang: said.lang, voiceLang: said.voice?.lang };
			utterances.push(noted);
			said.addEventListener('start', () => {
				noted.startedAt = Date.now();
			});
			for (const end of ['end', 'error'])
				said.addEventListener(end, () => {
					noted.endedAt = Date.now();
				});
			speak(said);
		};
		Object.assign(window, { utterances });
	});
	return page;
}

export const utterancesOf = (page: Page) =>
	page.evaluate(() => (window as unknown as { utterances: Utterance[] }).utterances);

export async function untilSpeaking(page: Page, count: number): Promise<void> {
	await page.waitForFunction(
		(wanted) => {
			const noted = (window as unknown as { utterances: Utterance[] }).utterances[wanted - 1];
			return noted?.startedAt !== undefined;
		},
		count,
		{ timeout: SPEECH_TIMEOUT_MS, polling: 50 },
	);
}

export const readingControl = (page: Page, target: string) => page.locator(`[data-read-aloud="${target}"]`);

export async function untilRead(page: Page): Promise<void> {
	await page.locator('[data-read-aloud-state="reading"]').waitFor({ state: 'detached', timeout: SPEECH_TIMEOUT_MS });
}

export interface SectionText {
	blocks: string[];
	skipped: string;
}

/** The visible prose of a section as a reader sees it, taken from the page without the narration's own code. */
export function sectionText(page: Page, heading: string): Promise<SectionText> {
	return page.evaluate((id) => {
		const title = document.getElementById(id);
		if (!title) throw new Error(`The page has no section "${id}".`);
		const row = title.parentElement?.querySelector('[data-read-aloud]') ? title.parentElement : title;
		const blocks = [title.innerText];
		const skipped: string[] = [];
		for (let part = row.nextElementSibling as HTMLElement | null; part; part = part.nextElementSibling as HTMLElement) {
			if (part.querySelector('h1, h2') || part.matches('h1, h2')) break;
			if (part.matches('pre, table') || part.querySelector('pre, table')) skipped.push(part.innerText);
			else if (part.matches('ul, ol'))
				blocks.push(...[...part.children].map((item) => (item as HTMLElement).innerText));
			else blocks.push(part.innerText);
		}
		return { blocks: blocks.filter((block) => block.trim()), skipped: skipped.join(' ') };
	}, heading);
}

/** The chat open on a stored conversation with one answer; sign-in and the stored conversation are stand-ins. */
export async function openAnswer(page: Page, markdown: string) {
	await page.addInitScript(() => {
		localStorage.setItem('v10r:signed-in-until', String(Date.now() + 100_000));
		localStorage.setItem('v10r:voice-input', JSON.stringify({ path: 'site-service' }));
	});
	const messages = [
		{ id: 'question', role: 'user', content: '?' },
		{ id: 'answer', role: 'assistant', content: markdown },
	];
	await page.route('**/api/ai/conversations**', (route) =>
		route.fulfill({
			json: {
				data: route.request().url().endsWith('/conversations')
					? { items: [{ id: 'kept', title: 'Kept talk', updatedAt: new Date().toISOString() }] }
					: { messages, turns: [] },
			},
		}),
	);
	await page.route('**/api/account/shell**', (route) =>
		route.fulfill({
			json: {
				data: {
					session: {
						user: { id: 'reader-1', name: 'Ada', email: 'ada@example.test' },
						expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
						transcriptionOffered: true,
					},
					isAdmin: false,
					announcements: [],
				},
			},
		}),
	);
	await page.goto('/impressum', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: /Velo/ }).first().click();
	const chat = page.getByRole('complementary', { name: 'Velo assistant' });
	await chat.getByRole('button', { name: 'Toggle history' }).click();
	await chat.getByRole('button', { name: 'Kept talk' }).click();
	const control = chat.locator('[data-read-aloud]');
	await control.waitFor();
	return { chat, control };
}
