import { type Browser, chromium, type Page } from 'playwright';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const START = '/cost-efficiency';
const TARGET = '/ontology';
const STEP_MS = 15_000;
const SETTLE_MS = 150;
const MINUTE = 60_000;

interface Tab {
	page: Page;
	checks: () => number;
	knows: () => boolean;
	deploy: () => void;
	offline: (value: boolean) => Promise<void>;
	at: () => Promise<number>;
}

async function openTab(browser: Browser, origin: string, failUnseenChunks = false): Promise<Tab> {
	const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, userAgent: BROWSER_UA });
	const page = await context.newPage();
	let deployed = false;
	let checks = 0;
	let knows = false;
	let offline = false;
	const seen = new Set<string>();
	await context.route('**/_app/version.json', async (route) => {
		checks += 1;
		if (offline) return route.abort('internetdisconnected');
		if (!deployed) return route.continue();
		knows = true;
		return route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ version: 'next-deployment' }),
		});
	});
	await context.route('**/_app/immutable/**', (route) => {
		const path = new URL(route.request().url()).pathname;
		if (deployed && failUnseenChunks && !seen.has(path)) return route.fulfill({ status: 404, body: '' });
		seen.add(path);
		return route.continue();
	});
	await page.clock.install();
	await page.goto(origin + START, { waitUntil: 'load' });
	await page.waitForTimeout(500);
	return {
		page,
		checks: () => checks,
		knows: () => knows,
		deploy: () => {
			deployed = true;
		},
		offline: async (value) => {
			offline = value;
			await context.setOffline(value);
		},
		at: () => page.evaluate(() => Date.now()),
	};
}

async function advance(page: Page, ms: number) {
	for (let elapsed = 0; elapsed < ms; elapsed += STEP_MS) {
		await page.clock.runFor(Math.min(STEP_MS, ms - elapsed));
		await page.waitForTimeout(SETTLE_MS);
	}
}

async function untilKnown(tab: Tab, limitMs: number): Promise<number | null> {
	const from = await tab.at();
	for (let elapsed = 0; elapsed <= limitMs; elapsed += STEP_MS) {
		if (tab.knows()) return (await tab.at()) - from;
		await advance(tab.page, STEP_MS);
	}
	return tab.knows() ? (await tab.at()) - from : null;
}

async function setHidden(page: Page, hidden: boolean) {
	await page.evaluate((hide) => {
		Object.defineProperty(document, 'visibilityState', {
			configurable: true,
			get: () => (hide ? 'hidden' : 'visible'),
		});
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => hide });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	}, hidden);
	await page.waitForTimeout(SETTLE_MS);
}

async function navigate(page: Page): Promise<'full load' | 'in-app'> {
	const documentRequest = page
		.waitForRequest((request) => request.isNavigationRequest() && request.frame() === page.mainFrame(), {
			timeout: 5_000,
		})
		.then(() => 'full load' as const)
		.catch(() => 'in-app' as const);
	await page.evaluate((href) => {
		const link = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
			(a) => new URL(a.href).pathname === href,
		);
		if (!link) throw new Error(`no link to ${href}`);
		link.click();
	}, TARGET);
	return documentRequest;
}

async function idleHour(browser: Browser, origin: string, hidden: boolean) {
	const tab = await openTab(browser, origin);
	if (hidden) await setHidden(tab.page, true);
	const before = tab.checks();
	await advance(tab.page, 60 * MINUTE);
	await tab.page.context().close();
	return { checksPerHour: tab.checks() - before };
}

async function visibleIdle(browser: Browser, origin: string) {
	const tab = await openTab(browser, origin);
	tab.deploy();
	const detectedMs = await untilKnown(tab, 20 * MINUTE);
	await advance(tab.page, 31 * MINUTE);
	const prompted = await tab.page.getByText('A new version is available.').count();
	const nextNavigation = await navigate(tab.page);
	await tab.page.context().close();
	return { detectedMs, promptShownWithin31Min: prompted > 0, nextNavigation };
}

async function hiddenTab(browser: Browser, origin: string) {
	const tab = await openTab(browser, origin);
	await setHidden(tab.page, true);
	tab.deploy();
	const detectedHiddenMs = await untilKnown(tab, 20 * MINUTE);
	await tab.page.context().close();
	return { detectedHiddenMs };
}

async function hiddenThenShown(browser: Browser, origin: string) {
	const tab = await openTab(browser, origin);
	await setHidden(tab.page, true);
	await advance(tab.page, 10 * MINUTE);
	tab.deploy();
	await setHidden(tab.page, false);
	const knewWhenShown = tab.knows();
	await tab.page.context().close();
	return { knewWhenShown };
}

async function onFocus(browser: Browser, origin: string) {
	const tab = await openTab(browser, origin);
	tab.deploy();
	await tab.page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await tab.page.waitForTimeout(SETTLE_MS);
	const knewOnFocus = tab.knows();
	const nextNavigation = await navigate(tab.page);
	await tab.page.context().close();
	return { knewOnFocus, nextNavigation };
}

async function navigationBeforeDetection(browser: Browser, origin: string, failUnseenChunks: boolean) {
	const tab = await openTab(browser, origin, failUnseenChunks);
	tab.deploy();
	const navigation = await navigate(tab.page);
	await tab.page.waitForTimeout(1_000);
	const knows = tab.knows();
	await tab.page.context().close();
	return { navigation, knowsAfterNavigation: knows };
}

async function reconnect(browser: Browser, origin: string) {
	const tab = await openTab(browser, origin);
	await tab.offline(true);
	tab.deploy();
	await advance(tab.page, 10 * MINUTE);
	const knewOffline = tab.knows();
	await tab.offline(false);
	await tab.page.evaluate(() => window.dispatchEvent(new Event('online')));
	const detectedAfterReconnectMs = await untilKnown(tab, 20 * MINUTE);
	await tab.page.context().close();
	return { knewOffline, detectedAfterReconnectMs };
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

async function main() {
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
	try {
		const result = {
			visibleIdleHour: await idleHour(browser, origin, false),
			hiddenIdleHour: await idleHour(browser, origin, true),
			visibleIdle: await visibleIdle(browser, origin),
			hiddenTab: await hiddenTab(browser, origin),
			hiddenThenShown: await hiddenThenShown(browser, origin),
			focus: await onFocus(browser, origin),
			navigationIntact: await navigationBeforeDetection(browser, origin, false),
			navigationToRemovedChunk: await navigationBeforeDetection(browser, origin, true),
			reconnect: await reconnect(browser, origin),
		};
		console.log(process.argv.includes('--json') ? JSON.stringify(result) : JSON.stringify(result, null, 2));
	} finally {
		await browser.close();
	}
}

await main();
