import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import { nextRelease, openRelease, openTab, type Release, reloadOffer } from './next-release.ts';
import type { Trip } from './shared-trip/editor.ts';

/**
 * A save conflict and an app update meet in one editor. Real: Chromium, the shell with its service
 * worker, the state modules, HTTP, the lost answer and the reload. Simulated: the document server
 * (memory, in this file), the other writer (writes there directly) and the release (a changed worker
 * and version file). Needs a production build: `docs/blueprint/testing/strategy.md`.
 */

test.setTimeout(60_000);

const START: Trip = { title: 'Trip', city: 'Bonn', days: '2' };

function openTripServer() {
	let stored = { content: START, version: 0 };
	let losesAnswer = false;
	const accepted: Trip[] = [];
	const store = (content: Trip) => {
		stored = { content, version: stored.version + 1 };
	};
	return {
		answers: ((incoming, outgoing) => {
			if (incoming.url !== '/api/shared-trip') return false;
			const reply = (status: number, body: object) => {
				outgoing.writeHead(status, { 'content-type': 'application/json' });
				outgoing.end(JSON.stringify(body));
			};
			if (incoming.method !== 'PUT') {
				reply(200, stored);
				return true;
			}
			let body = '';
			incoming.on('data', (chunk) => {
				body += chunk;
			});
			incoming.on('end', () => {
				const sent = JSON.parse(body);
				if (sent.version !== stored.version) return reply(409, {});
				store(sent.content);
				accepted.push(sent.content);
				if (!losesAnswer) return reply(200, { version: stored.version });
				losesAnswer = false;
				outgoing.writeHead(200, { 'content-length': 100 });
				outgoing.write('{', () => outgoing.destroy());
			});
			return true;
		}) satisfies Parameters<typeof openRelease>[1],
		someoneElseWrites: (fields: Partial<Trip>) => store({ ...stored.content, ...fields }),
		loseNextAnswer: () => {
			losesAnswer = true;
		},
		accepted,
		get trip() {
			return stored.content;
		},
	};
}

let editorScript: string;
let site: Release;
let server: ReturnType<typeof openTripServer>;

test.beforeAll(async () => {
	const [bundle] = (await build({
		configFile: false,
		logLevel: 'error',
		build: {
			write: false,
			lib: { entry: 'tests/browser/shared-trip/editor.ts', name: 'sharedTrip', formats: ['iife'] },
		},
	})) as Rolldown.RolldownOutput[];
	editorScript = bundle.output[0].code;
});
test.beforeEach(async ({ baseURL, context }) => {
	server = openTripServer();
	site = await openRelease(baseURL ?? '', server.answers);
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: site.origin }]);
	await context.addInitScript(() => {
		const { addEventListener } = window;
		window.addEventListener = function (this: Window, ...listener: Parameters<typeof addEventListener>) {
			if (listener[0] === 'popstate') Object.assign(window, { routerListens: true });
			addEventListener.apply(this, listener);
		} as typeof addEventListener;
	});
});
test.afterEach(() => site.close());

const trip = (page: Page) => page.getByRole('region', { name: 'Trip' });
const field = (page: Page, name: keyof Trip) => trip(page).getByLabel(`Trip ${name}`);
const status = (page: Page) => trip(page).getByRole('status');
const press = (page: Page, name: string) => trip(page).getByRole('button', { name, exact: true }).click();

async function mountEditor(page: Page) {
	await page.waitForFunction(() => 'routerListens' in window);
	await page.evaluate(`${editorScript}; sharedTrip.openTripEditor()`);
	await expect(status(page)).toHaveText('Saved');
}

async function openEditor(context: BrowserContext) {
	const tab = await openTab(context, `${site.origin}/impressum`);
	await mountEditor(tab.page);
	return tab;
}

async function showsTrip(page: Page, shown: Trip) {
	for (const name of ['title', 'city', 'days'] as const) await expect(field(page, name)).toHaveValue(shown[name]);
}

test('separate edits survive a lost answer, a concurrent change and an update that waits for them', async ({
	context,
}) => {
	const { page, questions, answers, sameDocument } = await openEditor(context);
	server.loseNextAnswer();
	await field(page, 'title').fill('Rhine');
	await expect(status(page)).toHaveText('Not saved');
	expect(server.trip.title).toBe('Rhine');
	server.someoneElseWrites({ days: '5' });
	await field(page, 'title').fill('Rhine valley');
	await expect(status(page)).toHaveText('Changed elsewhere');

	await nextRelease(site, page);
	await reloadOffer(page).click();
	await expect.poll(() => questions).toEqual(['confirm']);
	expect(await sameDocument()).toBe(true);
	await showsTrip(page, { ...START, title: 'Rhine valley' });
	expect(server.trip).toEqual({ ...START, title: 'Rhine', days: '5' });

	await press(page, 'Combine');
	await expect(status(page)).toHaveText('Saved');
	const both = { ...START, title: 'Rhine valley', days: '5' };
	expect(server.trip).toEqual(both);
	await showsTrip(page, both);

	await expect(reloadOffer(page)).toHaveCount(1);
	answers(true);
	await reloadOffer(page).click();
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual(['confirm', 'confirm']);
	await mountEditor(page);
	await showsTrip(page, both);
	await expect(trip(page).getByRole('button')).toHaveCount(0);
	expect(server.trip).toEqual(both);
});

test('an update accepted during a conflict gives the draft back and asks about each difference', async ({
	context,
}) => {
	const { page, questions, answers, sameDocument } = await openEditor(context);
	server.someoneElseWrites({ title: 'Mosel', days: '5' });
	await field(page, 'title').fill('Rhine');
	await expect(status(page)).toHaveText('Changed elsewhere');
	await press(page, 'Combine');
	await expect(trip(page).getByRole('button', { name: 'Keep their title: Mosel' })).toBeVisible();

	await nextRelease(site, page);
	answers(true);
	await reloadOffer(page).click();
	await expect.poll(sameDocument).toBe(false);
	expect(questions).toEqual(['confirm']);

	await mountEditor(page);
	await showsTrip(page, { title: 'Mosel', city: 'Bonn', days: '5' });
	await press(page, 'Restore draft');
	await expect(status(page)).toHaveText('Changed elsewhere');
	await showsTrip(page, { title: 'Rhine', city: 'Bonn', days: '2' });
	await press(page, 'Combine');
	await press(page, 'Keep my title: Rhine');
	await expect(status(page)).toHaveText('Changed elsewhere');
	expect(server.accepted).toEqual([]);
	await press(page, 'Keep their days: 5');
	await expect(status(page)).toHaveText('Saved');
	expect(server.trip).toEqual({ title: 'Rhine', city: 'Bonn', days: '5' });
});

test('an editor nobody typed into updates without a question and shows the concurrent change', async ({ context }) => {
	const { page, questions, sameDocument } = await openEditor(context);
	server.someoneElseWrites({ days: '5' });
	await nextRelease(site, page);
	await reloadOffer(page).click();
	await expect.poll(sameDocument).toBe(false);
	await mountEditor(page);
	await showsTrip(page, { ...START, days: '5' });
	expect(questions).toEqual([]);
	expect(server.accepted).toEqual([]);
	await expect(trip(page).getByRole('button')).toHaveCount(0);
});
