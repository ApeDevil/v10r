import { afterEach, describe, expect, it, vi } from 'vitest';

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
		immutable: [{ path: '_app/immutable/nodes/offline.js' }, { path: '_app/immutable/nodes/other.js' }],
		prerendered: [{ path: 'offline' }],
	}));
	vi.stubGlobal('caches', {
		open: async (name: string) => {
			if (!stores.has(name)) stores.set(name, new FakeCache());
			return stores.get(name);
		},
		keys: async () => [...stores.keys()],
		delete: async (name: string) => stores.delete(name),
	});
	vi.stubGlobal('fetch', (request: Request) => network(request));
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
	const visit = (path: string, mode = 'cors') => {
		const request = new Request(new URL(path, ORIGIN));
		Object.defineProperty(request, 'mode', { value: mode });
		return dispatch('fetch', { request, preloadResponse: Promise.resolve(undefined) });
	};
	return { actions, dispatch, visit };
}

const cachedPaths = () => [...stores.values()].flatMap((cache) => [...cache.entries.keys()]).sort();

async function installed(version = '1', tabs: Tab[] = []) {
	stores = new Map();
	network = async (request) => served(new URL(request.url).pathname === '/offline' ? OFFLINE_HTML : request.url);
	const worker = await startWorker(version, tabs);
	await worker.dispatch('install');
	await worker.dispatch('activate');
	return worker;
}

afterEach(() => {
	vi.unstubAllGlobals();
	for (const id of ['$app/service-worker', '$app/env', '$app/manifest']) vi.doUnmock(id);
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
