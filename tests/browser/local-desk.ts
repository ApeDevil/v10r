import type { Page } from '@playwright/test';
import { expect } from './fixed-conditions.ts';

export const PROJECT = 'Plans/Velociraptor/projects/Velociraptor';

/** The folder is a real browser handle in the browser's private storage, so no native window opens. */
export const pretendFolderPicker = (page: Page) =>
	page.addInitScript(() =>
		Object.assign(window, {
			showDirectoryPicker: async () =>
				(await navigator.storage.getDirectory()).getDirectoryHandle('Plans', { create: true }),
		}),
	);

export const desk = (page: Page) => page.getByTestId('local-desk');
export const mode = (page: Page, name: string) => page.getByRole('group', { name: 'Which Desk' }).getByText(name);
export const tree = (page: Page) => page.getByRole('tree');
export const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name });
export const text = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
export const status = (page: Page) => page.locator('[data-status]').filter({ visible: true });

export async function openLocalDesk(page: Page) {
	await page.goto('/showcases/desk');
	await expect(async () => {
		await mode(page, 'This device').click();
		await expect(desk(page)).toBeVisible({ timeout: 1000 });
	}).toPass();
}

export async function connect(page: Page, { remember = false } = {}) {
	await desk(page).getByRole('button', { name: 'Create a workspace' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Velociraptor');
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await expect(text(page, 'Untitled.md')).toBeFocused();
	if (remember) await chooseInWorkspaceMenu(page, 'Remember this folder');
	await rename(page, 'Velociraptor', 'Secret diary');
	await expect(row(page, 'Secret diary')).toBeVisible();
}

export async function chooseInWorkspaceMenu(page: Page, command: string) {
	await desk(page).getByRole('button', { name: 'Workspace', exact: true }).click();
	await page.getByRole('menuitem', { name: command }).click();
}

/** After a reload one click opens the remembered folder again. */
export const goOn = (page: Page) => desk(page).getByRole('button', { name: 'Continue in Velociraptor' }).click();

export const refresh = (page: Page) => desk(page).getByRole('button', { name: 'Refresh' }).click();

export async function newDocument(page: Page, name: string, content = '') {
	const untouched = row(page, 'Untitled.md');
	if (await untouched.count()) await untouched.click();
	else await desk(page).getByRole('button', { name: 'New document' }).click();
	await expect(text(page, 'Untitled.md')).toBeVisible();
	await rename(page, 'Untitled.md', name);
	await expect(text(page, `${name}.md`)).toBeVisible();
	await expect(row(page, 'Untitled.md')).toHaveCount(0);
	if (!content) return;
	await text(page, `${name}.md`).fill(content);
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
}

export async function rename(page: Page, from: string, to: string) {
	await choose(page, from, 'Rename');
	await typeName(page, to);
}

/** The tree ignores Enter for a moment after the field has opened. */
export async function typeName(page: Page, name: string) {
	const field = tree(page).getByRole('textbox');
	await expect(async () => {
		await field.fill(name, { timeout: 500 });
		await field.press('Enter');
		await expect(field).toHaveCount(0, { timeout: 500 });
	}).toPass();
}

export async function choose(page: Page, name: string, command: string) {
	await row(page, name).last().click({ button: 'right' });
	await page.getByRole('menuitem', { name: command }).click();
}

export const files = (page: Page) =>
	page.evaluate(async (path) => {
		const found: Record<string, string> = {};
		const walk = async (at: FileSystemDirectoryHandle, prefix: string) => {
			for await (const [name, entry] of at.entries()) {
				if (name === '.workspace' || name === 'project.json') continue;
				if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, `${prefix}${name}/`);
				else
					found[prefix + name] = new TextDecoder('utf-8', { ignoreBOM: true }).decode(
						await (await (entry as FileSystemFileHandle).getFile()).arrayBuffer(),
					);
			}
		};
		let at = await navigator.storage.getDirectory();
		for (const part of path.split('/')) at = await at.getDirectoryHandle(part);
		await walk(at, '');
		return found;
	}, PROJECT);

export const writeFile = (page: Page, name: string, content: string) =>
	page.evaluate(
		async ([path, name, content]) => {
			let at = await navigator.storage.getDirectory();
			for (const part of path.split('/')) at = await at.getDirectoryHandle(part);
			const stream = await (await at.getFileHandle(name, { create: true })).createWritable();
			await stream.write(content);
			await stream.close();
		},
		[PROJECT, name, content],
	);

/** An account without a database: the Desk's page data says who is signed in, as after a sign-in in another tab. */
export async function playAccount(page: Page) {
	let signedIn = false;
	await page.route('**/desk/__data.json*', async (route) => {
		const response = await route.fetch();
		const answer = await response.json();
		for (const node of answer.nodes) {
			const [root] = node?.data ?? [];
			if (root?.session === undefined || !signedIn) continue;
			const at = node.data.length;
			node.data.push(
				{ expiresAt: at + 1, user: at + 2 },
				new Date(Date.now() + 86_400_000).toISOString(),
				{ id: at + 3, email: at + 4, name: at + 3 },
				'ada',
				'ada@example.test',
			);
			root.session = at;
		}
		for (const node of answer.nodes) {
			const [root] = node?.data ?? [];
			if (root?.deskGuest !== undefined) root.deskGuest = node.data.push(!signedIn) - 1;
		}
		await route.fulfill({ response, json: answer });
	});
	return async (next: boolean) => {
		signedIn = next;
		await expect(async () => {
			await page.evaluate((signedIn) => {
				if (signedIn) localStorage.setItem('v10r:auth-pending', String(Date.now()));
				else localStorage.clear();
				window.dispatchEvent(new Event('focus'));
			}, signedIn);
			await expect(mode(page, signedIn ? 'My account' : 'Demo')).toBeVisible({ timeout: 2000 });
		}).toPass();
	};
}

/** Everything a browser keeps for this site by itself, as text. */
export const keptByTheBrowser = (page: Page) =>
	page.evaluate(async () => {
		const kept: unknown[] = [
			{ ...localStorage },
			{ ...sessionStorage },
			document.cookie,
			location.href,
			document.title,
		];
		for (const { name = '' } of await indexedDB.databases()) {
			const database = await new Promise<IDBDatabase>((resolve, reject) => {
				const opening = indexedDB.open(name);
				opening.onsuccess = () => resolve(opening.result);
				opening.onerror = () => reject(opening.error);
			});
			for (const store of database.objectStoreNames)
				kept.push(
					name,
					await new Promise((resolve) => {
						const reading = database.transaction(store).objectStore(store).getAll();
						reading.onsuccess = () => resolve(reading.result);
					}),
				);
			database.close();
		}
		return JSON.stringify(kept);
	});
