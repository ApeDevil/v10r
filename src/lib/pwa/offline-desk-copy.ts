/**
 * The copy of the Desk's application files that lets it open without a connection. It is made when a person asks for it and
 * then renewed by each new worker. Only hashed build files go in and the prerendered offline page, which opens the Desk
 * for the Desk's address: nothing a person wrote, nothing that depends on who is signed in.
 *
 * Every release has a cache of its own, and the page is stored last, so a cache that holds the page is complete. The copy
 * of the release before stays: a tab that kept its unsaved work through an update still loads its parts from there.
 */
import { mayCache } from './sw-policy.ts';

const COPY = 'offline-desk-';
const AT_ONCE = 6;

const OFFLINE_PAGE = '/offline';

/** The message a page sends to have the copy made. The answers come back on the port sent along. */
export const PREPARE_OFFLINE_DESK = 'PREPARE_OFFLINE_DESK';

export type OfflineDeskProgress = { state: 'preparing'; done: number; total: number } | { state: 'ready' | 'failed' };

/** The addresses that open the Desk, in any language. */
export const opensDesk = (pathname: string) => /^(?:\/[a-z]{2})?(?:\/showcases)?\/desk\/?$/.test(pathname);

async function completeCopies(): Promise<string[]> {
	const complete: string[] = [];
	for (const name of await caches.keys()) {
		if (name.startsWith(COPY) && (await (await caches.open(name)).match(OFFLINE_PAGE))) complete.push(name);
	}
	return complete;
}

/** The page of the latest complete copy. */
export async function offlineDeskPage(): Promise<Response | undefined> {
	const latest = (await completeCopies()).at(-1);
	return latest ? (await caches.open(latest)).match(OFFLINE_PAGE) : undefined;
}

export async function fromOfflineDesk(request: Request): Promise<Response | undefined> {
	for (const name of await caches.keys()) {
		const hit = name.startsWith(COPY) && (await (await caches.open(name)).match(request));
		if (hit) return hit;
	}
}

export interface OfflineDeskRelease {
	version: string;
	/** Pathnames of everything the Desk can load later. */
	files: readonly string[];
	/** Every hashed file of this release. */
	immutable: readonly string[];
}

async function fetched(address: string, options?: RequestInit): Promise<Response> {
	const response = await fetch(address, options);
	if (!mayCache(response)) throw new Error(`${address} answered ${response.status}`);
	return response;
}

/** The page names no file of another release, or the copy would mix two. */
function filesOfPage(html: string, immutable: ReadonlySet<string>): string[] {
	const named = [...html.matchAll(/_app\/immutable\/[^"'`\s)]+/g)].map(([path]) => `/${path}`);
	if (named.length === 0 || named.some((path) => !immutable.has(path)))
		throw new Error('The page belongs to another release.');
	return named;
}

async function makeCopy(
	{ version, files, immutable }: OfflineDeskRelease,
	report: (progress: OfflineDeskProgress) => void,
): Promise<void> {
	if (files.length === 0) throw new Error('This build has no offline Desk.');
	const name = COPY + version;
	const copy = await caches.open(name);
	if (await copy.match(OFFLINE_PAGE)) return;
	const page = await fetched(OFFLINE_PAGE, { cache: 'no-cache', credentials: 'omit' });
	const needed = [...new Set([...filesOfPage(await page.clone().text(), new Set(immutable)), ...files])];
	let done = 0;
	const store = async (path: string) => {
		if (!(await copy.match(path))) await copy.put(path, (await caches.match(path)) ?? (await fetched(path)));
		done += 1;
		report({ state: 'preparing', done, total: needed.length });
	};
	report({ state: 'preparing', done, total: needed.length });
	for (let at = 0; at < needed.length; at += AT_ONCE) await Promise.all(needed.slice(at, at + AT_ONCE).map(store));
	await copy.put(OFFLINE_PAGE, page);

	const kept = (await completeCopies()).slice(-2);
	for (const other of await caches.keys()) {
		if (other.startsWith(COPY) && !kept.includes(other)) await caches.delete(other);
	}
}

export function offlineDeskCopy(release: OfflineDeskRelease) {
	const listeners = new Set<(progress: OfflineDeskProgress) => void>();
	const tell = (progress: OfflineDeskProgress) => {
		for (const listener of listeners) listener(progress);
	};
	let underway: Promise<void> | undefined;

	/** Two tabs that ask at the same time share one copy. */
	async function prepare(listener: (progress: OfflineDeskProgress) => void = () => {}): Promise<void> {
		listeners.add(listener);
		underway ??= makeCopy(release, tell).then(
			() => tell({ state: 'ready' }),
			async () => {
				const copy = await caches.open(COPY + release.version);
				if (!(await copy.match(OFFLINE_PAGE))) await caches.delete(COPY + release.version);
				tell({ state: 'failed' });
			},
		);
		await underway;
		underway = undefined;
		listeners.delete(listener);
	}

	return {
		prepare,
		/** For a new worker: whoever had a copy keeps one. If that fails, the copy of the earlier release still opens. */
		async renew(): Promise<void> {
			if ((await completeCopies()).length > 0) await prepare();
		},
	};
}
