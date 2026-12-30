import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { worldPlaces } from '../../scripts/local-world/world-places.ts';
import { FEATURES } from './features.ts';
import type { Way } from './person.ts';
import { Stage } from './stage.ts';
import type { FirstUse } from './task.ts';

const VISITS = 3;
/** Lighthouse's middle-class phone on slow 4G. */
const SLOW_PHONE = { slowdown: 4, latency: 150, bytesPerSecond: (1.6 * 1024 * 1024) / 8 };

const isBuild = () => readFileSync(worldPlaces().runningSite, 'utf8').startsWith('build');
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

/** Presses as soon as the control shows, and again until the page answers, like someone in a hurry. */
async function firstUse(page: Page, path: string, { opens, ready }: FirstUse) {
	await page.goto(path, { waitUntil: 'commit' });
	const control = page.getByRole('button', { name: opens, exact: true });
	await control.waitFor();
	const seen = await sinceNavigation(page);
	const hasAnswered = () =>
		control.evaluate((button) => button.ariaBusy === 'true' || button.ariaExpanded === 'true').catch(() => true);
	let lostClicks = -1;
	do {
		lostClicks++;
		await control.click({ noWaitAfter: true });
	} while (!(await hasAnswered()));
	const answers = await sinceNavigation(page);
	await expect(page.getByRole('textbox', { name: ready, exact: true })).toBeEditable({ timeout: 30_000 });
	return { seen, answers, usable: await sinceNavigation(page), lostClicks };
}

test.describe.configure({ mode: 'serial' });

for (const { name, firstUse: use } of FEATURES) {
	for (const way of ['desktop', 'phone'] satisfies Way[]) {
		test(`${name}, ${way}: time to usable`, async ({ browser }) => {
			test.skip(!isBuild(), 'only the production build has a time that means something: world:start --build');
			const stage = new Stage(browser, way);
			const visits: Awaited<ReturnType<typeof firstUse>>[] = [];
			for (const { page } of await stage.people(VISITS)) {
				if (way === 'phone') await slowDown(page);
				visits.push(await firstUse(page, use.path(stage), use));
				await page.context().close();
			}
			const middle = (moment: 'seen' | 'answers' | 'usable') =>
				`${Math.round(median(visits.map((visit) => visit[moment])))} ms`;
			const lost = visits.reduce((sum, { lostClicks }) => sum + lostClicks, 0);
			console.log(
				`    seen after ${middle('seen')}, answers a press after ${middle('answers')}, usable after ${middle('usable')} (median of ${VISITS} first visits; ${lost} presses came too early)`,
			);
		});
	}
}
