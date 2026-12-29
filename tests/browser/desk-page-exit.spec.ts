import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { stringify } from 'devalue';

/** Leaving the Desk inside the 300 ms save delay. The signed-in Desk runs on a played server: no database. */

test.use({ serviceWorkers: 'block' });

interface StoredWorkspace {
	id: string;
	name: string;
	layout: { version: number; root: Leaf; panels: Record<string, unknown> };
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}
interface Leaf {
	type: 'leaf';
	id: string;
	tabs: string[];
	activeTab: string;
}

const panel = (id: string, label: string) => ({ id, type: id, label, icon: 'i-lucide-file', closable: true });
const panels = { 'io-log': panel('io-log', 'I/O Log'), preview: panel('preview', 'Preview') };
const arrangement = (activeTab: string) => ({
	version: 1,
	root: { type: 'leaf' as const, id: 'only', tabs: ['io-log', 'preview'], activeTab },
	panels,
	activityBarPosition: 'left',
	focusedLeafId: 'only',
});

function playServer(account: string, workspaceIds: string[]) {
	const stamp = '2026-12-25T00:00:00.000Z';
	const workspaces: StoredWorkspace[] = workspaceIds.map((id, sortOrder) => ({
		id,
		name: id,
		layout: arrangement('io-log'),
		sortOrder,
		createdAt: stamp,
		updatedAt: stamp,
	}));
	return { account, workspaces, active: workspaceIds[0] ?? null };
}

async function openSignedInDesk(context: BrowserContext, first: ReturnType<typeof playServer>) {
	let server = first;
	const saves: { save?: { id: string; layout: StoredWorkspace['layout'] }; activate: string }[] = [];
	await context.addCookies([{ name: 'v10r_consent', value: 'necessary', url: test.info().project.use.baseURL }]);
	await context.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found' } } }));
	await context.route('**/api/desk/workspaces/sync', async (route) => {
		const body = route.request().postDataJSON();
		saves.push(body);
		const stored = server.workspaces.find((w) => w.id === body.save?.id);
		if (!stored) return route.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
		stored.layout = body.save.layout;
		await route.fulfill({ json: { data: { saved: true, activeId: body.activate } } });
	});
	await context.route('**/showcases/desk/__data.json**', async (route) => {
		const { account } = server;
		const session = {
			user: { id: account, name: account, email: `${account}@example.test` },
			expiresAt: new Date(Date.now() + 360_000_000).toISOString(),
		};
		const shell = { session, isAdmin: false, announcements: [], staticDelivery: false, locale: 'en' };
		const style = { paletteId: 'P1', typographyId: 'T4', radiusId: 'R3' };
		const desk = {
			...shell,
			deskGuest: false,
			deskTheme: { workspace: {}, typeStyles: {}, activePresetId: null },
			deskPresets: [],
			deskWorkspaces: server.workspaces,
			deskActiveWorkspaceId: server.active,
			blogAuthor: { granted: false, pendingRequest: null },
			justGrantedKinds: [],
		};
		const nodes = [{ ...shell, themeMode: 'system', sidebarWidth: 240, style }, desk, { title: 'Desk' }];
		const served = nodes.map((data) => ({ type: 'data', data: JSON.parse(stringify(data)), uses: {} }));
		await route.fulfill({ json: { type: 'data', nodes: [null, ...served] } });
	});
	const page = await context.newPage();
	await page.addInitScript(
		([key, value]) => {
			if (localStorage.getItem('seeded')) return;
			localStorage.setItem('seeded', '1');
			localStorage.setItem(key, value);
		},
		[`desk-layout:${first.account}`, JSON.stringify(arrangement('io-log'))],
	);
	await page.goto('/showcases/desk');
	await expect(tab(page, 'I/O Log')).toHaveAttribute('aria-selected', 'true');
	await settle(page);
	const signIn = (next: typeof first) => {
		server = next;
	};
	return { page, saves, signIn };
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const settle = (page: Page) => page.waitForTimeout(500);

async function selectAndLeave(page: Page, name: string) {
	const newDocument = page.waitForEvent('load');
	await tab(page, name).evaluate((element: HTMLElement) => {
		element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		requestAnimationFrame(() => location.reload());
	});
	await newDocument;
}

test('a visitor finds the last arrangement after leaving inside the save delay', async ({ page }) => {
	await page.goto('/showcases/desk');
	await expect(tab(page, 'Budget sheet')).toHaveAttribute('aria-selected', 'false');
	await settle(page);
	await selectAndLeave(page, 'Budget sheet');
	await expect(tab(page, 'Budget sheet')).toHaveAttribute('aria-selected', 'true');
});

test('leaving after Reset demo does not bring the old arrangement back', async ({ page }) => {
	await page.goto('/showcases/desk');
	await expect(tab(page, 'Budget sheet')).toHaveAttribute('aria-selected', 'false');
	await settle(page);
	const newDocument = page.waitForEvent('load');
	await tab(page, 'Budget sheet').evaluate((element: HTMLElement) => {
		element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		requestAnimationFrame(() => {
			for (const button of document.querySelectorAll('button'))
				if (button.textContent?.includes('Reset demo')) button.click();
		});
	});
	await newDocument;
	await expect(tab(page, 'Budget sheet')).toHaveAttribute('aria-selected', 'false');
});

test('a signed-in reader without a workspace finds the last arrangement', async ({ context }) => {
	const { page, saves } = await openSignedInDesk(context, playServer('ada', []));
	await selectAndLeave(page, 'Preview');
	await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true');
	expect(saves).toEqual([]);
});

test('a workspace is saved once per change, on the server and in the browser', async ({ context }) => {
	const { page, saves } = await openSignedInDesk(context, playServer('ada', ['wsp_ada']));
	await selectAndLeave(page, 'Preview');
	await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true');
	expect(saves.map(({ save }) => [save?.id, save?.layout.root.activeTab])).toEqual([['wsp_ada', 'preview']]);
	await settle(page);
	await page.reload();
	await expect(tab(page, 'Preview')).toHaveAttribute('aria-selected', 'true');
	expect(saves).toHaveLength(1);
});

test('a page that is hidden and shown again does not repeat its save', async ({ context }) => {
	const { page, saves } = await openSignedInDesk(context, playServer('ada', ['wsp_ada']));
	const writes = await tab(page, 'Preview').evaluate(async (element: HTMLElement) => {
		let count = 0;
		const { setItem } = Storage.prototype;
		Storage.prototype.setItem = function (key, value) {
			if (key === 'desk-layout:ada') count++;
			setItem.call(this, key, value);
		};
		const hide = () => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
		element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		await new Promise(requestAnimationFrame);
		hide();
		await new Promise((resolve) => setTimeout(resolve, 600));
		hide();
		await new Promise((resolve) => setTimeout(resolve, 100));
		return count;
	});
	expect(writes).toBe(1);
	expect(saves).toHaveLength(1);
});

test('the next account on this browser gets its own arrangement', async ({ context }) => {
	const { page, signIn } = await openSignedInDesk(context, playServer('ada', ['wsp_ada']));
	const bob = playServer('bob', ['wsp_bob']);
	signIn(bob);
	await selectAndLeave(page, 'Preview');
	await expect(tab(page, 'Explorer')).toBeVisible();
	await settle(page);
	const kept = await page.evaluate(() =>
		['ada', 'bob'].map((id) => localStorage.getItem(`desk-layout:${id}`)?.includes('"id":"only"')),
	);
	expect(kept).toEqual([true, false]);
	expect(bob.workspaces[0].layout.root.activeTab).toBe('io-log');
});
