import { createServer, request as forward, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type BrowserContext, expect, type Page } from '@playwright/test';

const HOUR = 60 * 60 * 1000;

export const reloadOffer = (page: Page) => page.getByRole('button', { name: 'Reload', exact: true });

/**
 * The build under test behind an address where a newer release can appear. `answers` may take a
 * request for itself by returning true.
 */
export async function openRelease(
	baseURL: string,
	answers: (incoming: IncomingMessage, outgoing: ServerResponse) => boolean = () => false,
) {
	let released = false;
	const target = new URL(baseURL);
	const server = createServer((incoming, outgoing) => {
		if (answers(incoming, outgoing)) return;
		if (released && incoming.url === '/_app/version.json') {
			outgoing.setHeader('content-type', 'application/json');
			return outgoing.end('{"version":"next"}');
		}
		const headers = { ...incoming.headers, 'accept-encoding': 'identity' };
		const onward = forward(
			{ host: target.hostname, port: target.port, path: incoming.url, method: incoming.method, headers },
			(answer) => {
				const newWorker = released && incoming.url === '/service-worker.js';
				const { 'content-length': length, ...rest } = answer.headers;
				outgoing.writeHead(answer.statusCode ?? 502, newWorker ? rest : answer.headers);
				answer.on('end', () => outgoing.end(newWorker ? '\n// next' : undefined));
				answer.pipe(outgoing, { end: false });
			},
		);
		onward.on('error', () => outgoing.destroy());
		incoming.pipe(onward);
	});
	await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
	return {
		origin: `http://localhost:${(server.address() as AddressInfo).port}`,
		release: () => {
			released = true;
		},
		close: () => server.close(),
	};
}

export type Release = Awaited<ReturnType<typeof openRelease>>;

export async function openTab(
	context: BrowserContext,
	address: string,
	prepare: (page: Page) => Promise<unknown> = async () => {},
) {
	const page = await context.newPage();
	const questions: string[] = [];
	let answer = false;
	page.on('dialog', async (dialog) => {
		questions.push(dialog.type());
		await (answer ? dialog.accept() : dialog.dismiss());
	});
	await prepare(page);
	await page.clock.install();
	await page.goto(address);
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
	await page.evaluate(() => Object.assign(window, { firstDocument: true }));
	return {
		page,
		questions,
		answers: (value: boolean) => {
			answer = value;
		},
		sameDocument: () => page.evaluate(() => 'firstDocument' in window).catch(() => false),
	};
}

/** The release is out, its worker waits, and the tab has been open long enough to be told. */
export async function nextRelease(site: Release, page: Page) {
	site.release();
	await page.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		await registration.update();
	});
	await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting);
	await page.clock.runFor(6 * 60 * 1000);
	await expect(async () => {
		await page.clock.fastForward(HOUR);
		await expect(reloadOffer(page)).toBeVisible({ timeout: 500 });
	}).toPass();
}
