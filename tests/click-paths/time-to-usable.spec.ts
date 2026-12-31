import { expect, type Page, test } from '@playwright/test';
import { FEATURES } from './features.ts';
import { STARTED, type Way } from './person.ts';
import { Stage } from './stage.ts';
import type { FirstUse } from './task.ts';

const VISITS = 3;
/** Lighthouse's middle-class phone on slow 4G. */
const SLOW_PHONE = { slowdown: 4, latency: 150, bytesPerSecond: (1.6 * 1024 * 1024) / 8 };

const median = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)];
const sinceNavigation = (page: Page) => page.evaluate(() => performance.now());

async function slowDown(page: Page): Promise<void> {
	const { slowdown: rate, latency, bytesPerSecond } = SLOW_PHONE;
	const browser = await page.context().newCDPSession(page);
	await browser.send('Emulation.setCPUThrottlingRate', { rate });
	await browser.send('Network.emulateNetworkConditions', {
		offline: false,
		latency,
		downloadThroughput: bytesPerSecond,
		uploadThroughput: bytesPerSecond,
	});
}

/** Presses once, as soon as the control shows, and then only waits, like someone who trusts the site. */
async function firstUse(page: Page, path: string, { opens, opening, ready }: FirstUse) {
	await page.goto(path, { waitUntil: 'commit' });
	const control = page.getByRole('button', { name: opens, exact: true });
	await control.waitFor();
	const seen = await sinceNavigation(page);
	await control.click({ noWaitAfter: true });
	const answer = page.getByRole('status').filter({ hasText: opening, visible: true });
	const drawer = page.getByRole('dialog');
	await expect(answer.or(drawer).first(), 'the first press is answered').toBeVisible({ timeout: 2_000 });
	const answers = await sinceNavigation(page);
	const wasEarly = (await page.locator(STARTED).count()) === 0;
	await expect(page.getByRole('textbox', { name: ready, exact: true }), 'the first press opens it').toBeEditable({
		timeout: 30_000,
	});
	return { seen, answers, usable: await sinceNavigation(page), wasEarly };
}

test.describe.configure({ mode: 'serial' });

for (const { name, firstUse: use } of FEATURES) {
	for (const way of ['desktop', 'phone'] satisfies Way[]) {
		test(`${name}, ${way}: time to usable`, async ({ browser }) => {
			const stage = new Stage(browser, way);
			const visits: Awaited<ReturnType<typeof firstUse>>[] = [];
			for (const { page } of await stage.people(VISITS)) {
				if (way === 'phone') await slowDown(page);
				visits.push(await firstUse(page, use.path(stage), use));
				await page.context().close();
			}
			const middle = (moment: 'seen' | 'answers' | 'usable') =>
				`${Math.round(median(visits.map((visit) => visit[moment])))} ms`;
			const early = visits.filter(({ wasEarly }) => wasEarly).length;
			if (way === 'phone') expect(early, 'presses made before the page has started').toBeGreaterThan(0);
			console.log(
				`    seen after ${middle('seen')}, answers a press after ${middle('answers')}, usable after ${middle('usable')} (median of ${VISITS} first visits; ${early} pressed before the page had started)`,
			);
		});
	}
}
