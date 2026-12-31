import { afterEach, describe, expect, it, vi } from 'vitest';
import { type OfflineDeskProgress, PREPARE_OFFLINE_DESK } from './offline-desk-copy.ts';

const ORIGIN = 'https://www.example.com';
const OFFLINE_HTML = '<title>offline</title><script src="/_app/immutable/nodes/offline.js"></script>';

class FakeCache {
	entries = new Map<string, Response>();
	private key = (request: RequestInfo) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).pathname;
	async match(request: RequestInfo) {
		return this.entries.get(this.key(request))?.clone();
	}
	async put(request: RequestInfo, response: Response) {
		this.entries.set(this.key(request), response);
	}
	async addAll(paths: string[]) {
		for (const path of paths) this.entries.set(path, await network(new Request(new URL(path, ORIGIN))));
	}
}

let stores: Map<string, FakeCache>;
let network: (request: Request) => Promise<Response>;

function served(body: string, headers: Record<string, string> = {}) {
	const response = new Response(body, { headers });
	Object.defineProperty(response, 'type', { value: 'basic' });
	const clone = response.clone.bind(response);
	response.clone = () => Object.defineProperty(clone(), 'type', { value: 'basic' });
	return response;
}

interface Tab {
	url: string;
	controlled: boolean;
}

async function startWorker(version: string, tabs: Tab[] = []) {
	const listeners = new Map<string, (event: unknown) => void>();
	const actions: string[] = [];
	const scope = {
		location: new URL(`${ORIGIN}/service-worker.js`),
		addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
		skipWaiting: () => actions.push('skipWaiting'),
		registration: {
			navigationPreload: { enable: async () => actions.push('preload') },
			showNotification: async (title: string, options: { data: unknown }) =>
				actions.push(`show ${title} ${JSON.stringify(options.data)}`),
		},
		clients: {
			matchAll: async ({ includeUncontrolled = false }: { includeUncontrolled?: boolean } = {}) =>
				tabs
					.filter((tab) => tab.controlled || includeUncontrolled)
					.map((tab) => ({
						url: tab.url,
						focus: async () => actions.push('focus'),
						navigate: async (path: string) => {
							if (!tab.controlled) throw new TypeError('not controlled by this worker');
							actions.push(`navigate ${path}`);
						},
					})),
			openWindow: async (path: string) => actions.push(`open ${path}`),
		},
	};
	vi.resetModules();
	vi.doMock('$app/service-worker', () => ({ self: scope }));
	vi.doMock('$app/env', () => ({ version }));
	vi.doMock('$app/manifest', () => ({
		assets: [{ path: 'icons/icon-192.png' }, { path: 'models/chair.glb' }],
		immutable: ['offline', 'other', 'desk', 'editor'].map((name) => ({ path: `_app/immutable/nodes/${name}.js` })),
		prerendered: [{ path: 'offline' }],
	}));
	vi.doMock('../../service-worker/offline-desk-files.ts', () => ({
		OFFLINE_DESK_FILES: ['_app/immutable/nodes/desk.js', '_app/immutable/nodes/editor.js'],
	}));
	vi.stubGlobal('caches', {
		open: async (name: string) => {
			if (!stores.has(name)) stores.set(name, new FakeCache());
			return stores.get(name);
		},
		keys: async () => [...stores.keys()],
		match: async (request: RequestInfo) => {
			for (const store of stores.values()) {
				const hit = await store.match(request);
				if (hit) return hit;
			}
		},
		delete: async (name: string) => stores.delete(name),
	});
	vi.stubGlobal('fetch', (request: Request | string, options?: RequestInit) =>
		network(typeof request === 'string' ? new Request(new URL(request, ORIGIN), options) : request),
	);
	const workerModule = '../../service-worker/index.ts';
	await import(/* @vite-ignore */ workerModule);

	async function dispatch(type: string, detail: Record<string, unknown> = {}) {
		const pending: Promise<unknown>[] = [];
		let answer: Promise<Response> | undefined;
		listeners.get(type)?.({
			waitUntil: (work: Promise<unknown>) => pending.push(work),
			respondWith: (response: Promise<Response>) => {
				answer = response;
			},
			...detail,
		});
		const response = await answer;
		await Promise.all(pending);
		return response;
	}
	const visit = (path: string, mode = 'cors', preloaded?: Response) => {
		const request = new Request(new URL(path, ORIGIN));
		Object.defineProperty(request, 'mode', { value: mode });
		return dispatch('fetch', { request, preloadResponse: Promise.resolve(preloaded) });
	};
	return { actions, dispatch, visit };
}

const site = async (request: Request) =>
	served(new URL(request.url).pathname === '/offline' ? OFFLINE_HTML : request.url);
const offline = async () => {
	throw new TypeError('offline');
};

const cachedPaths = () => [...stores.values()].flatMap((cache) => [...cache.entries.keys()]).sort();

async function installed(version = '1', tabs: Tab[] = []) {
	stores = new Map();
	network = site;
	const worker = await startWorker(version, tabs);
	await worker.dispatch('install');
	await worker.dispatch('activate');
	return worker;
}

afterEach(() => {
	vi.unstubAllGlobals();
	for (const id of ['$app/service-worker', '$app/env', '$app/manifest', '../../service-worker/offline-desk-files.ts'])
		vi.doUnmock(id);
});

describe('the worker as shipped', () => {
	const SHELL = ['/_app/immutable/nodes/offline.js', '/icons/icon-192.png', '/offline'];

	it('installs only the offline shell and waits instead of taking over', async () => {
		const { actions } = await installed();
		expect(cachedPaths()).toEqual(SHELL);
		expect(actions).not.toContain('skipWaiting');
	});

	it('stores nothing a signed-in page loads, and falls back to the offline page, never to an earlier page', async () => {
		const { visit } = await installed();
		expect(await (await visit('/account', 'navigate'))?.text()).toContain('/account');
		expect(await visit('/account/__data.json')).toBeUndefined();
		expect(await visit('/api/account/shell')).toBeUndefined();
		expect(cachedPaths()).toEqual(SHELL);

		network = async () => {
			throw new TypeError('offline');
		};
		expect(await (await visit('/account', 'navigate'))?.text()).toBe(OFFLINE_HTML);
	});

	it('asks once for the way back from a sign-in provider, with a preload and without', async () => {
		const { visit } = await installed();
		const asked: string[] = [];
		network = async (request) => {
			asked.push(request.url);
			return site(request);
		};
		const wayBack = '/api/auth/callback/telegram?code=c&state=s';
		expect(await (await visit(wayBack, 'navigate', served('signed in')))?.text()).toBe('signed in');
		expect(asked).toEqual([]);
		expect((await visit(wayBack, 'navigate'))?.ok).toBe(true);
		expect(asked).toEqual([`${ORIGIN}${wayBack}`]);
		expect(cachedPaths()).toEqual(SHELL);
	});

	it('passes a server error through instead of hiding it behind the offline page', async () => {
		const { visit } = await installed();
		network = async () => new Response('down', { status: 503 });
		expect((await visit('/account', 'navigate'))?.status).toBe(503);
	});

	it('keeps a hashed asset on first use, but not one answered as private', async () => {
		const { visit } = await installed();
		await visit('/_app/immutable/nodes/other.js');
		network = async () => served('x', { 'cache-control': 'private' });
		await visit('/_app/immutable/nodes/secret.js');
		expect(cachedPaths()).toEqual([
			'/_app/immutable/nodes/offline.js',
			'/_app/immutable/nodes/other.js',
			'/icons/icon-192.png',
			'/offline',
		]);
	});

	it('drops earlier builds on activation and on sign-out, and leaves other features’ caches', async () => {
		const { dispatch } = await installed('2');
		const add = () => {
			for (const name of ['cache-1', 'v10r-provisioned-voice-v1']) stores.set(name, new FakeCache());
		};
		add();
		await dispatch('activate');
		expect([...stores.keys()].sort()).toEqual(['cache-2', 'v10r-provisioned-voice-v1']);
		add();
		await dispatch('message', { data: 'FLUSH' });
		expect([...stores.keys()].sort()).toEqual(['cache-2', 'v10r-provisioned-voice-v1']);
	});

	it('takes over only when the page asks', async () => {
		const { actions, dispatch } = await installed();
		await dispatch('message', { data: 'something else' });
		expect(actions).not.toContain('skipWaiting');
		await dispatch('message', { data: 'SKIP_WAITING' });
		expect(actions).toContain('skipWaiting');
	});
});

describe('the offline Desk', () => {
	type Worker = Awaited<ReturnType<typeof startWorker>>;
	const COPY = [
		'/_app/immutable/nodes/desk.js',
		'/_app/immutable/nodes/editor.js',
		'/_app/immutable/nodes/offline.js',
		'/offline',
	];
	/** Tells the copy's page from the one every worker stores. */
	const COPIED_HTML = '<title>copied</title>';
	const copies = () => [...stores.keys()].filter((name) => name.startsWith('offline-desk-'));

	async function prepare({ dispatch }: Worker) {
		const answers: OfflineDeskProgress[] = [];
		const port = { postMessage: (answer: OfflineDeskProgress) => answers.push(answer) };
		await dispatch('message', { data: PREPARE_OFFLINE_DESK, ports: [port] });
		return answers;
	}

	async function release(version: string) {
		const worker = await startWorker(version);
		await worker.dispatch('install');
		await worker.dispatch('activate');
		return worker;
	}

	it('is copied only when asked for, and holds its page and build files, nothing else', async () => {
		const worker = await installed();
		expect(copies()).toEqual([]);
		const answers = await prepare(worker);
		expect(answers.at(0)).toEqual({ state: 'preparing', done: 0, total: 3 });
		expect(answers.at(-1)).toEqual({ state: 'ready' });
		expect([...(stores.get('offline-desk-1')?.entries.keys() ?? [])].sort()).toEqual(COPY);
	});

	it('opens for the address of the Desk in any language, only when the network fails, and loads its parts', async () => {
		const worker = await installed();
		await prepare(worker);
		await stores.get('offline-desk-1')?.put('/offline', served(COPIED_HTML));
		expect(await (await worker.visit('/showcases/desk', 'navigate'))?.text()).toContain('/showcases/desk');
		network = offline;
		for (const address of ['/showcases/desk', '/de/showcases/desk', '/desk', '/showcases/desk?open=editor'])
			expect(await (await worker.visit(address, 'navigate'))?.text()).toBe(COPIED_HTML);
		for (const address of ['/', '/showcases', '/showcases/desk/other', '/showcases/supply/desk/adaptive'])
			expect(await (await worker.visit(address, 'navigate'))?.text()).toBe(OFFLINE_HTML);
		expect((await worker.visit('/_app/immutable/nodes/editor.js'))?.ok).toBe(true);
	});

	it.each([
		[
			'a file is missing',
			async (request: Request) =>
				request.url.endsWith('editor.js') ? new Response('', { status: 404 }) : site(request),
		],
		['the network goes away', offline],
		[
			'a file is private',
			async (request: Request) =>
				request.url.endsWith('editor.js') ? served('x', { 'cache-control': 'private' }) : site(request),
		],
		[
			'the page is of another release',
			async (request: Request) =>
				request.url.endsWith('/offline') ? served('<script src="/_app/immutable/nodes/newer.js">') : site(request),
		],
	])('leaves no half copy when %s, and can be asked again', async (_when, broken) => {
		const worker = await installed();
		network = broken;
		expect((await prepare(worker)).at(-1)).toEqual({ state: 'failed' });
		expect(copies()).toEqual([]);
		network = site;
		expect((await prepare(worker)).at(-1)).toEqual({ state: 'ready' });
	});

	it('is renewed by the next release, which loads only what changed and keeps one earlier copy', async () => {
		await prepare(await installed());
		const asked: string[] = [];
		network = (request) => {
			asked.push(new URL(request.url).pathname);
			return site(request);
		};
		await release('2');
		expect(asked.filter((path) => /(?:desk|editor)\.js$/.test(path))).toEqual([]);
		expect(copies()).toEqual(['offline-desk-1', 'offline-desk-2']);
		await release('3');
		expect(copies()).toEqual(['offline-desk-2', 'offline-desk-3']);
	});

	it('stays as it was when the next release cannot be copied, and does not hold that release back', async () => {
		await prepare(await installed());
		await stores.get('offline-desk-1')?.put('/offline', served(COPIED_HTML));
		network = async (request) => (request.cache === 'no-cache' ? new Response('', { status: 503 }) : site(request));
		const next = await release('2');
		expect(copies()).toEqual(['offline-desk-1']);
		network = offline;
		expect(await (await next.visit('/showcases/desk', 'navigate'))?.text()).toBe(COPIED_HTML);
	});

	it('is not copied by a release for somebody who never asked', async () => {
		await installed();
		await release('2');
		expect(copies()).toEqual([]);
	});

	it('is copied once when two tabs ask at the same time', async () => {
		const worker = await installed();
		let pages = 0;
		network = (request) => {
			if (request.url.endsWith('/offline')) pages += 1;
			return site(request);
		};
		const both = await Promise.all([prepare(worker), prepare(worker)]);
		expect(both.map((answers) => answers.at(-1))).toEqual([{ state: 'ready' }, { state: 'ready' }]);
		expect(pages).toBe(1);
	});
});

describe('push in the worker', () => {
	const click = { notification: { close: () => {}, data: { navigate: '/account/notifications?n=1' } } };

	it('shows a notification even for a payload it cannot read', async () => {
		const { actions, dispatch } = await installed();
		await dispatch('push', {
			data: {
				json: () => {
					throw new SyntaxError('not JSON');
				},
			},
		});
		expect(actions).toContain('show v10r {"navigate":"/account/notifications"}');
	});

	it('a tap reuses a tab this worker controls', async () => {
		const { actions, dispatch } = await installed('1', [{ url: `${ORIGIN}/`, controlled: true }]);
		await dispatch('notificationclick', click);
		expect(actions.slice(-2)).toEqual(['focus', 'navigate /account/notifications?n=1']);
	});

	it('a tap opens a window when the only open tab is not controlled, which a worker may not navigate', async () => {
		const { actions, dispatch } = await installed('1', [{ url: `${ORIGIN}/`, controlled: false }]);
		await dispatch('notificationclick', click);
		expect(actions).toContain('open /account/notifications?n=1');
		expect(actions).not.toContain('focus');
	});
});
