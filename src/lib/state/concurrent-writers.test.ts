import { describe, expect, it, vi } from 'vitest';
import { createDocumentAutosave, type DocumentSave, type DocumentSnapshot } from './document-autosave.ts';
import { OptimisticValue } from './optimistic.svelte.ts';

interface World {
	enabled(): string[];
	run(action: string): void;
	check(): void;
	settle(): Promise<void>;
}

const microtasks = async () => {
	for (let i = 0; i < 12; i++) await Promise.resolve();
};

async function everyInterleaving(create: () => World | Promise<World>): Promise<number> {
	let schedules = 0;
	const open: string[][] = [[]];
	for (let prefix = open.pop(); prefix; prefix = open.pop()) {
		const world = await create();
		const taken = [...prefix];
		try {
			for (const action of prefix) {
				world.run(action);
				await microtasks();
			}
			for (let next = world.enabled(); next.length > 0; next = world.enabled()) {
				for (const other of next.slice(1)) open.push([...taken, other]);
				taken.push(next[0]);
				world.run(next[0]);
				await microtasks();
				world.check();
			}
			await world.settle();
		} catch (cause) {
			throw new Error(`Schedule: ${taken.join(' → ')}`, { cause });
		}
		schedules++;
	}
	return schedules;
}

interface Request {
	arrive: () => void;
	arrived: boolean;
	answer: () => void;
	lose: () => void;
}

function network() {
	const requests: Request[] = [];
	return {
		requests,
		send<T>(onServer: () => T): Promise<T> {
			return new Promise((resolve, reject) => {
				const done = () => requests.splice(requests.indexOf(request), 1);
				let result: T;
				const request: Request = {
					arrived: false,
					arrive: () => {
						result = onServer();
						request.arrived = true;
					},
					answer: () => {
						done();
						resolve(result);
					},
					lose: () => {
						done();
						reject(new Error('no answer'));
					},
				};
				requests.push(request);
			});
		},
	};
}

type Page = Record<string, number>;

interface EditingPlan {
	edits: Record<string, number>;
	losses: number;
	refreshes: number;
	checksVersion?: boolean;
}

function documentWorld({ checksVersion = true, ...plan }: EditingPlan) {
	const server: DocumentSnapshot<Page> = { content: {}, version: 0 };
	let { losses, refreshes } = plan;
	const commits: string[] = [];
	const tabs = Object.entries(plan.edits).map(([name, edits]) => {
		const wire = network();
		const slot: { draft: Page | null } = { draft: null };
		let saves = 0;
		const autosave = createDocumentAutosave<Page>({
			load: () => wire.send(() => ({ content: { ...server.content }, version: server.version })),
			save: ({ content, version }) => {
				saves++;
				return wire.send((): DocumentSave => {
					if (checksVersion && version !== server.version) return { status: 'conflict' };
					server.content = Object.fromEntries(Object.entries(content).reverse());
					commits.push(name);
					return { status: 'saved', version: ++server.version };
				});
			},
			drafts: {
				write: (_version, content) => {
					slot.draft = content;
				},
				clear: () => {
					slot.draft = null;
				},
				discard: () => {},
				list: () => [],
			},
			apply: () => {},
			delayMs: 1_000_000,
		});
		return { name, wire, slot, autosave, left: edits, typed: 0, saves: () => saves };
	});
	type Tab = (typeof tabs)[number];

	const type = (tab: Tab) => {
		tab.left--;
		tab.autosave.change({ ...tab.autosave.draft.content, [tab.name]: ++tab.typed });
		void tab.autosave.flush();
	};
	const deliverAll = async () => {
		await microtasks();
		for (let busy = true; busy; ) {
			busy = false;
			for (const { wire } of tabs) {
				const request = wire.requests[0];
				if (!request) continue;
				busy = true;
				if (!request.arrived) request.arrive();
				request.answer();
				await microtasks();
			}
		}
	};

	const world = {
		async open() {
			for (const tab of tabs) void tab.autosave.refresh();
			await deliverAll();
			return world;
		},
		enabled: () =>
			tabs.flatMap((tab) => {
				const [request] = tab.wire.requests;
				return [
					...(tab.left > 0 ? [`${tab.name} types`] : []),
					...(refreshes > 0 && !request ? [`${tab.name} refreshes`] : []),
					...(request ? [`${tab.name} ${request.arrived ? 'is answered' : 'reaches the server'}`] : []),
					...(request && losses > 0 ? [`${tab.name} gets no answer`] : []),
				];
			}),
		run(action: string) {
			const tab = tabs.find(({ name }) => action.startsWith(`${name} `)) as Tab;
			const [request] = tab.wire.requests;
			if (action.endsWith('types')) type(tab);
			else if (action.endsWith('refreshes')) {
				refreshes--;
				void tab.autosave.refresh();
			} else if (action.endsWith('is answered')) request.answer();
			else if (action.endsWith('reaches the server')) request.arrive();
			else {
				losses--;
				request.lose();
			}
		},
		check() {
			for (const { name, typed, slot, autosave } of tabs) {
				const stored = server.content[name] ?? 0;
				expect(Math.max(stored, slot.draft?.[name] ?? 0), `the last edit of ${name}`).toBe(typed);
				expect(autosave.snapshot.unsaved).toBe(slot.draft !== null);
				if (commits.every((writer) => writer === name)) {
					expect(autosave.snapshot.conflict, `${name} in conflict with nobody`).toBe(false);
				}
			}
		},
		async settle() {
			await deliverAll();
			for (let round = 0; round < tabs.length; round++) {
				for (const tab of tabs) {
					void tab.autosave.flush();
					await deliverAll();
					world.check();
					if (!tab.autosave.snapshot.conflict) continue;
					void tab.autosave.rebase((base, local, remote) => {
						expect(remote).toEqual(server.content);
						expect(base).toBeDefined();
						return { ...remote, [tab.name]: local[tab.name] };
					});
					await deliverAll();
				}
			}
			for (const tab of tabs) {
				expect(tab.autosave.snapshot).toMatchObject({ conflict: false, unsaved: false });
				expect(server.content[tab.name]).toBe(tab.typed);
				expect(tab.saves()).toBeLessThanOrEqual(2 * tab.typed + plan.losses + 1);
			}
		},
	};
	return world;
}

describe('two editors of one document', () => {
	it.each<{ name: string; schedules: number; plan: EditingPlan }>([
		{ name: 'saving over each other', schedules: 228, plan: { edits: { ada: 2, bob: 1 }, losses: 0, refreshes: 0 } },
		{
			name: 'when one request or answer is lost',
			schedules: 80,
			plan: { edits: { ada: 1, bob: 1 }, losses: 1, refreshes: 0 },
		},
		{
			name: 'when a refresh races the saves',
			schedules: 672,
			plan: { edits: { ada: 1, bob: 1 }, losses: 0, refreshes: 1 },
		},
		{
			name: 'when one editor loses two answers',
			schedules: 2035,
			plan: { edits: { ada: 3 }, losses: 2, refreshes: 1 },
		},
	])('keep every edit or report a conflict in every order, $name', async ({ plan, schedules }) => {
		expect(await everyInterleaving(() => documentWorld(plan).open())).toBe(schedules);
	});

	it('lose an edit in some order when the server does not check the version', async () => {
		const plan = { edits: { ada: 1, bob: 1 }, losses: 0, refreshes: 0, checksVersion: false };
		await expect(everyInterleaving(() => documentWorld(plan).open())).rejects.toMatchObject({
			cause: { message: expect.stringContaining('the last edit of') },
		});
	});

	it('leave a third write for the user when the choice was made against an older text', async () => {
		let stored: DocumentSnapshot<string> = { content: 'start', version: 0 };
		const editor = createDocumentAutosave<string>({
			load: async () => stored,
			save: async ({ content, version }) => {
				if (version !== stored.version) return { status: 'conflict' };
				stored = { content, version: version + 1 };
				return { status: 'saved', version: stored.version };
			},
			drafts: { write: vi.fn(), clear: vi.fn(), discard: vi.fn(), list: () => [] },
			apply: () => {},
		});
		await editor.refresh();
		editor.change('mine');
		stored = { content: 'theirs', version: 1 };
		await editor.flush();
		const shown = stored.content;
		stored = { content: 'a third write', version: 2 };

		const keepMine = (_base: string | undefined, local: string, remote: string) => (remote === shown ? local : null);
		expect(await editor.rebase(keepMine)).toBe('unresolved');
		expect(stored.content).toBe('a third write');
		expect(editor.draft.content).toBe('mine');
	});
});

type Answer = 'the whole value' | 'nothing';

function optimisticWorld(answers: Record<string, Answer>, refreshes: number) {
	const wire = network();
	const server: Page = { ada: 0, bob: 0 };
	const value = new OptimisticValue<Page>({ ...server });
	const open = new Map<string, Request>();
	const accepted = new Set<string>();
	let left = Object.keys(answers);
	let reread = false;

	const track = (name: string) => open.set(name, wire.requests[wire.requests.length - 1]);
	const click = (name: string) => {
		left = left.filter((other) => other !== name);
		void value
			.mutate({
				key: name,
				apply: (page) => ({ ...page, [name]: page[name] + 1 }),
				commit: () =>
					wire.send(() => {
						server[name]++;
						return answers[name] === 'nothing' ? undefined : { ...server };
					}),
			})
			.then((outcome) => {
				accepted.add(name);
				if (outcome.ok && outcome.stale) reread = true;
			});
	};

	return {
		enabled: () => [
			...left.map((name) => `${name} clicks`),
			...(refreshes > 0 ? ['page refreshes'] : []),
			...[...open].map(([name, request]) => `${name} ${request.arrived ? 'is answered' : 'reaches the server'}`),
		],
		run(action: string) {
			const [name] = action.split(' ');
			if (action.endsWith('refreshes')) {
				refreshes--;
				void value
					.refresh(() => wire.send(() => ({ ...server })))
					.then((adopted) => {
						if (!adopted) reread = true;
					});
				track(name);
			} else if (action.endsWith('clicks')) {
				click(name);
				track(name);
			} else if (action.endsWith('is answered')) {
				open.get(name)?.answer();
				open.delete(name);
			} else open.get(name)?.arrive();
		},
		check() {
			for (const name of accepted) expect(value.confirmed[name], `the accepted click of ${name}`).toBeGreaterThan(0);
		},
		async settle() {
			expect(value.status).toBe('idle');
			if (reread) expect(await value.refresh(async () => ({ ...server }))).toBe(true);
			expect(value.current).toEqual(server);
		},
	};
}

describe('two changes to one optimistic value', () => {
	it.each<{ ada: Answer; bob: Answer; refreshes: number }>([
		{ ada: 'nothing', bob: 'nothing', refreshes: 1 },
		{ ada: 'nothing', bob: 'the whole value', refreshes: 1 },
		{ ada: 'the whole value', bob: 'the whole value', refreshes: 1 },
	])('both stay on the page and it ends on what the server holds, answers $ada and $bob', async ({
		refreshes,
		...answers
	}) => {
		expect(await everyInterleaving(() => optimisticWorld(answers, refreshes))).toBe(1680);
	});
});
