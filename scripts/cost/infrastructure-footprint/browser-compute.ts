import { spawn } from 'node:child_process';
import { chromium, type Page } from '@playwright/test';
import { BUILT_MODEL, REFUSED_MODEL } from './applications.ts';

export interface BrowserCompute {
	/** By name, whether it happened. */
	checks: Record<string, boolean>;
	/** Digest of the model file the browser built. */
	builtFile: string;
	buildMs: number[];
	/** Same-origin answers other than a success, by address. */
	missing: Record<string, number>;
	functionRuns: number;
}

const PORT = 4193;
const ORIGIN = `http://localhost:${PORT}`;
const VIEWER = `${ORIGIN}/3d/view`;
const BUILT = /^Built in (\d+) ms/;
const status = (page: Page) => page.locator('.viewer [role=status]');

async function startFiles(): Promise<() => void> {
	const server = spawn(
		process.execPath,
		['--experimental-strip-types', 'scripts/perf/serve-build-output.ts', '--port', String(PORT), '--files-only'],
		{ stdio: ['ignore', 'pipe', 'inherit'] },
	);
	await new Promise<void>((ready, fail) => {
		server.stdout.once('data', () => ready());
		server.once('exit', (code) => fail(new Error(`the file server ended with code ${code}`)));
	});
	return () => server.kill();
}

const importModel = (page: Page, model: unknown) =>
	page
		.locator('.viewer input[type=file]')
		.setInputFiles({ name: 'model.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(model)) });

async function built(page: Page): Promise<number> {
	const answer = status(page).filter({ hasText: BUILT });
	await answer.waitFor({ state: 'attached' });
	return Number(BUILT.exec((await answer.innerText()).trim())?.[1]);
}

const digestOfDownload = (page: Page) =>
	page.locator('.viewer a[download$=".glb"]').evaluate(async (link: HTMLAnchorElement) => {
		const file = await (await fetch(link.href)).arrayBuffer();
		const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', file));
		return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
	});

/** The compute-heavy page in Chromium, from a host that only has files. */
export async function computeInBrowser(): Promise<BrowserCompute> {
	const browser = await chromium.launch({
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
		args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
	});
	const stop = await startFiles();
	const missing: Record<string, number> = {};
	const checks: Record<string, boolean> = {};
	const open = async (prepare: (page: Page) => Promise<void> = async () => {}, javaScriptEnabled = true) => {
		const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' });
		const page = await context.newPage();
		page.setDefaultTimeout(20_000);
		page.on('response', (answer) => {
			if (answer.url().startsWith(ORIGIN) && answer.status() >= 400)
				missing[new URL(answer.url()).pathname] = answer.status();
		});
		await prepare(page);
		await page.goto(VIEWER);
		if (javaScriptEnabled) await page.locator('.viewer input[type=file]').waitFor({ state: 'attached' });
		return { context, page };
	};
	try {
		const { context, page } = await open();
		await importModel(page, BUILT_MODEL);
		const buildMs = [await built(page)];
		const builtFile = await digestOfDownload(page);
		checks['Build a model and download it'] = /^[\da-f]{64}$/.test(builtFile);

		await context.setOffline(true);
		await page.getByLabel('width', { exact: true }).fill('80');
		await page.getByRole('button', { name: 'Apply' }).click();
		await page.waitForFunction(
			(before) => {
				const link = document.querySelector<HTMLAnchorElement>('.viewer a[download$=".glb"]');
				return link !== null && link.href !== before;
			},
			await page.locator('.viewer a[download$=".glb"]').getAttribute('href'),
		);
		buildMs.push(await built(page));
		checks['Build again without a connection'] = (await digestOfDownload(page)) !== builtFile;
		await importModel(page, REFUSED_MODEL);
		const refusal = page.getByText('The definition was refused before anything was built', { exact: false }).first();
		await refusal.waitFor({ state: 'attached' });
		checks['Refuse a model over the limits'] = true;
		await context.close();

		const unpainted = await open((next) =>
			next.addInitScript(() => {
				HTMLCanvasElement.prototype.getContext = () => null;
			}),
		);
		await importModel(unpainted.page, BUILT_MODEL);
		await built(unpainted.page);
		checks['Without WebGL: same file, and the page says there is no picture'] =
			(await digestOfDownload(unpainted.page)) === builtFile &&
			(await unpainted.page.getByText('3D view unavailable').count()) > 0;
		await unpainted.context.close();

		const kernelless = await open((next) => next.route('**/*.wasm', (route) => route.abort()));
		await importModel(kernelless.page, BUILT_MODEL);
		await kernelless.page.getByText('The model was not built').first().waitFor({ state: 'attached' });
		checks['Without the WebAssembly kernel: nothing is built, and the page says so'] =
			(await kernelless.page.locator('.viewer a[download$=".glb"]').count()) === 0;
		await kernelless.context.close();

		const { functions } = (await (await fetch(`${ORIGIN}/__build-output/stats`)).json()) as { functions: unknown[] };
		return { checks, builtFile, buildMs, missing, functionRuns: functions.length };
	} finally {
		await browser.close();
		stop();
	}
}
