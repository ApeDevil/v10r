import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

/** Needs the dev server: it runs the steps of a copy one by one. The folder is a real handle in the browser's private storage. */
type Workbench = Awaited<
	ReturnType<typeof import('../../src/lib/workspace/project-transfer.fixture.ts').openTransferWorkbench>
>;
type TransferWindow = { workbench: Workbench };

async function openWorkbench(page: Page, folder: string) {
	await page.goto('/impressum');
	await page.evaluate(async (name) => {
		const root = await navigator.storage.getDirectory();
		const source = '/src/lib/workspace/project-transfer.fixture.ts';
		const { openTransferWorkbench } = await import(/* @vite-ignore */ source);
		const workbench = await openTransferWorkbench(await root.getDirectoryHandle(name, { create: true }));
		Object.assign(window, { workbench });
	}, folder);
}

function watchRequests(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() !== 'GET' || pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`);
	});
	return requests;
}

/** Without cookies, because the page sets its language while it starts. */
const storedInBrowser = (page: Page) =>
	page.evaluate(async () => {
		const databases = (await indexedDB.databases()).map(({ name }) => name);
		const session = Object.entries(sessionStorage).filter(([key]) => !key.startsWith('sveltekit:'));
		return JSON.stringify([{ ...localStorage }, session, databases]);
	});

test('takes a project to the example service and back beside the original, byte for byte', async ({ page }) => {
	await openWorkbench(page, 'Mine');
	const before = await storedInBrowser(page);
	const requests = watchRequests(page);
	const seen = await page.evaluate(async () => {
		const { workbench } = window as unknown as TransferWindow;
		const project = await workbench.fillFolder({ documents: 5, drafts: 4 });
		const original = await workbench.everythingInFolder(project);
		const there = await workbench.copy('to-service', project);
		const back = await workbench.copy('to-folder', project, 'Back again');
		return {
			outcomes: [there, back],
			original,
			after: await workbench.everythingInFolder(project),
			copy: back.status === 'verified' ? await workbench.everythingInFolder(back.project) : null,
		};
	});
	expect(seen.outcomes.map(({ status }) => status)).toEqual(['verified', 'verified']);
	expect(seen.after).toEqual(seen.original);
	expect(seen.copy).toEqual({ ...seen.original, name: 'Back again' });
	expect(requests).toEqual([]);
	expect(await storedInBrowser(page)).toBe(before);
});

test('closed while it copies into a folder, leaves no project there and can be done again', async ({ page }) => {
	await openWorkbench(page, 'Interrupted');
	await page.evaluate(async () => {
		const { workbench } = window as unknown as TransferWindow;
		const project = await workbench.fillService({ documents: 40, drafts: 3 });
		await new Promise<void>((underWay) => {
			void workbench.copy('to-folder', project, undefined, ({ step, done }) => {
				if (step === 'copying' && done === 5) underWay();
			});
		});
	});
	await openWorkbench(page, 'Interrupted');
	const outcome = await page.evaluate(async () => {
		const { workbench } = window as unknown as TransferWindow;
		const left = await workbench.projectsInFolder();
		const project = await workbench.fillService({ documents: 40, drafts: 3 });
		return { left, ...(await workbench.copy('to-folder', project)), found: await workbench.projectsInFolder() };
	});
	expect(outcome).toMatchObject({ left: 0, status: 'verified', found: 1 });
});
