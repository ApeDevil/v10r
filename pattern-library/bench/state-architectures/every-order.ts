import { evaluated, type SheetEditorFactory } from './sheet-editor.ts';
import { createSheetServer, sheetStorage } from './sheet-server.ts';

const CELLS = ['A1', 'B1', 'C1'];

/**
 * `tabs` opens the sheet twice for the same person; `interruptions` loses requests and answers.
 * `delays` lets reads and saves overlap in one cell: a read is answered later than it was asked, and
 * a save nobody waits for any more can still land. No page crashes there.
 */
export interface Situation {
	steps: number;
	tabs: 1 | 2;
	interruptions: boolean;
	delays?: boolean;
}

export interface Findings {
	orders: number;
	/** Orders after which a text the person typed is neither stored, shown nor backed up. */
	lost: number;
	/** Orders with delays after which the server holds something else than the person last chose. */
	overruled: number;
	/** Orders in which another writer's text was replaced and nobody was told. */
	replacedUnseen: number;
	/** Orders that report a conflict although nobody else wrote. */
	conflictWithNobody: number;
	/** Orders that report a conflict although the others changed different cells. */
	conflictWithoutOverlap: number;
	/** Orders after which another account or another sheet is offered the draft. */
	offeredToStrangers: number;
	/** Orders that saving, recovering and choosing cannot bring to rest. */
	stuck: number;
	/** The shortest order of each kind that was found. */
	shortest: Partial<Record<Finding, string>>;
}
type Finding = Exclude<keyof Findings, 'orders' | 'shortest'>;

const microtasks = async () => {
	for (let i = 0; i < 14; i++) await Promise.resolve();
};

interface Request {
	arrive(): void;
	answer(): void;
	fail(): void;
}
type Read = Pick<Request, 'arrive' | 'answer'> & { arrived: boolean };

function createWorld(create: SheetEditorFactory, { tabs, interruptions, delays = false }: Situation) {
	const start = Object.fromEntries(CELLS.map((label) => [label, `start ${label}`]));
	const server = createSheetServer(evaluated((label) => start[label], CELLS));
	const storage = sheetStorage();
	const everStored = new Set(Object.values(start));
	const foreign = new Set<string>();
	const owed = new Map<string, string>();
	const typedBy = new Map<string, number>();
	const overwrites = new Set<string>();
	let written = 0;
	/** An edit turned back before its text was stored is no edit: the text of another writer may then show. */
	let ownTextLanded = false;
	let lastTyped = start.B1;
	let crossed = false;
	let replacedUnseen = false;

	const stored = () => CELLS.map((label) => server.text(label));

	const openPage = (user = 'ada', file = 'budget') => {
		const told = new Set<string>();
		const page = {
			wire: null as Request | null,
			reads: [] as Read[],
			abandoned: [] as Request['arrive'][],
			opened: false,
			told,
			consent: false,
			loaded: stored(),
		};
		const editor = create({
			async load() {
				if (!delays || !page.opened) {
					page.opened = true;
					page.loaded = stored();
					return server.load();
				}
				return new Promise((resolve) => {
					let found: { texts: string[]; sheet: ReturnType<typeof server.load> } | null = null;
					const read: Read = {
						arrived: false,
						arrive() {
							found ??= { texts: stored(), sheet: server.load() };
							read.arrived = true;
						},
						answer() {
							read.arrive();
							page.reads = page.reads.filter((other) => other !== read);
							const { texts, sheet } = found as NonNullable<typeof found>;
							page.loaded = texts;
							resolve(sheet);
						},
					};
					page.reads.push(read);
				});
			},
			save: (save) =>
				new Promise((resolve, reject) => {
					let answer: ReturnType<typeof server.save> | null = null;
					const arrive = () => {
						if (answer) return;
						const before = stored();
						answer = server.save(save);
						if (delays && answer.status === 'saved' && stored()[1] !== before[1]) {
							ownTextLanded = true;
							if (stored()[1] !== lastTyped) owed.set('B1', lastTyped);
						}
						for (const [at, text] of stored().entries()) {
							everStored.add(text);
							if (text !== before[at] && foreign.has(before[at]) && !told.has(before[at]) && !page.consent) {
								replacedUnseen = true;
							}
						}
						if (answer.status === 'saved') page.consent = false;
					};
					page.wire = {
						arrive,
						answer() {
							arrive();
							page.wire = null;
							resolve(answer as NonNullable<typeof answer>);
						},
						fail() {
							page.wire = null;
							if (delays && !answer) page.abandoned.push(arrive);
							reject(new Error('no answer'));
						},
					};
				}),
			storage,
			user,
			file,
		});
		return { ...{ page, editor }, ready: editor.open() };
	};
	type Tab = ReturnType<typeof openPage>;

	const open: Tab[] = [openPage()];
	if (tabs === 2) open.push(openPage());

	const look = ({ page, editor }: Tab) => {
		const { conflict } = editor.status;
		for (const [at, label] of CELLS.entries()) {
			if (
				editor.shown(label) === page.loaded[at] ||
				(conflict && conflict !== 'whole sheet' && conflict.includes(label))
			) {
				page.told.add(page.loaded[at]);
			}
		}
	};
	const type = (tab: Tab, at: number, label: string, text = `ada ${++written}`) => {
		crossed ||= tab.editor.status.offers > 0 || (typedBy.get(label) ?? at) !== at;
		typedBy.set(label, at);
		owed.set(label, text);
		lastTyped = text;
		tab.editor.type(label, text);
		tab.editor.commit();
	};
	const giveUp = ({ editor }: Tab) => {
		const { conflict } = editor.status;
		for (const label of conflict === 'whole sheet' ? CELLS : (conflict ?? [])) {
			if (editor.shown(label) === owed.get(label)) owed.delete(label);
		}
	};
	const keepMine = (tab: Tab) => {
		const { conflict } = tab.editor.status;
		if (conflict === 'whole sheet') tab.page.consent = true;
		if (delays && conflict) {
			for (const label of typedBy.keys()) {
				const text = tab.editor.shown(label);
				if (ownTextLanded || text !== start[label]) owed.set(label, text);
			}
		}
		return tab.editor.keepMine();
	};

	const turnBack = (tab: Tab, at: number) => {
		type(tab, at, 'B1', start.B1);
		if (!ownTextLanded) owed.delete('B1');
	};
	const delayedActionsOf = (tab: Tab, at: number): Record<string, () => unknown> => {
		const { page, editor } = tab;
		const { unsaved, conflict } = editor.status;
		const [read] = page.reads;
		return {
			'types B1': () => type(tab, at, 'B1'),
			...(typedBy.has('B1') && editor.shown('B1') !== start.B1 && { 'turns B1 back': () => turnBack(tab, at) }),
			...(unsaved && !page.wire && { saves: () => editor.save() }),
			...(page.wire && {
				'has its save landed': () => page.wire?.arrive(),
				'is answered': () => page.wire?.answer(),
				'stops waiting': () => page.wire?.fail(),
			}),
			...(page.abandoned.length > 0 && { 'has an old save landed': () => page.abandoned.shift()?.() }),
			...(!page.wire && !read && { refreshes: () => editor.refresh() }),
			...(read && { 'gets what it read': () => read.answer() }),
			...(read && !read.arrived && { 'has its read served': () => read.arrive() }),
			...(conflict && { 'keeps mine': () => keepMine(tab) }),
		};
	};
	const actionsOf = (tab: Tab, at: number): Record<string, () => unknown> => {
		const { page, editor } = tab;
		const { unsaved, conflict, offers } = editor.status;
		return {
			'types A1': () => type(tab, at, 'A1'),
			...(tabs === 1 && { 'types B1': () => type(tab, at, 'B1') }),
			...(unsaved && !page.wire && { saves: () => editor.save() }),
			...(page.wire && { 'is answered': () => page.wire?.answer() }),
			...(page.wire &&
				interruptions && {
					'loses the answer': () => {
						page.wire?.arrive();
						page.wire?.fail();
					},
					'loses the request': () => page.wire?.fail(),
				}),
			crashes: () => {
				open[at] = openPage();
			},
			...(offers > 0 && !unsaved && !page.wire && { recovers: () => editor.recover() }),
			...(!page.wire && { refreshes: () => editor.refresh() }),
			...(conflict && {
				'keeps mine': () => keepMine(tab),
				'takes theirs': () => {
					giveUp(tab);
					return editor.takeTheirs();
				},
			}),
		};
	};
	const actions = (): Record<string, () => unknown> => ({
		...Object.fromEntries(
			open.flatMap((tab, at) =>
				Object.entries((delays ? delayedActionsOf : actionsOf)(tab, at)).map(([name, run]) => [
					tabs === 2 ? `tab ${at + 1} ${name}` : name,
					run,
				]),
			),
		),
		...Object.fromEntries(
			(delays ? ['B1'] : ['B1', 'C1']).map((label) => [
				`bob changes ${label}`,
				() => {
					const text = `bob ${++written}`;
					foreign.add(text);
					overwrites.add(label);
					if (delays && server.text(label) === owed.get(label)) owed.delete(label);
					server.save({ changed: { [label]: text }, version: server.load().version });
				},
			]),
		),
	});

	const answerAll = async (tab: Tab) => {
		await microtasks();
		for (let round = 0; round < 6 && (tab.page.wire || tab.page.reads.length > 0); round++) {
			tab.page.reads[0]?.answer();
			await microtasks();
			tab.page.wire?.answer();
			await microtasks();
		}
		look(tab);
	};
	const settleDelayed = async (tab: Tab) => {
		await answerAll(tab);
		for (let round = 0; round < 4; round++) {
			void (tab.editor.status.conflict ? keepMine(tab) : tab.editor.save());
			await answerAll(tab);
			if (tab.editor.status.conflict && round > 0) {
				giveUp(tab);
				void tab.editor.takeTheirs();
				await answerAll(tab);
			}
			void tab.editor.refresh();
			await answerAll(tab);
		}
	};

	const isKept = (text: string) =>
		everStored.has(text) ||
		open.some(({ editor }) => CELLS.some((label) => editor.shown(label) === text)) ||
		Array.from({ length: storage.length }, (_, at) => storage.getItem(storage.key(at) as string)).some((slot) =>
			slot?.includes(`"${text}"`),
		);

	return {
		ready: async () => {
			for (const tab of open) {
				await tab.ready;
				look(tab);
			}
		},
		actions,
		async run(action: string) {
			void Promise.resolve(actions()[action]()).catch(() => {});
			await microtasks();
			for (const tab of open) {
				await tab.ready;
				look(tab);
			}
		},
		async findings(): Promise<Set<Finding>> {
			const found = new Set<Finding>();
			const check = () => {
				if ([...owed.values()].some((text) => !isKept(text))) found.add('lost');
				if (replacedUnseen) found.add('replacedUnseen');
			};
			const conflicts = () => {
				for (const { editor } of open) {
					if (!editor.status.conflict || crossed) continue;
					if (overwrites.size === 0 && tabs === 1) found.add('conflictWithNobody');
					else if (tabs === 1 && ![...overwrites].some((label) => typedBy.has(label)))
						found.add('conflictWithoutOverlap');
				}
			};
			check();
			conflicts();
			if (delays) {
				for (const tab of open) {
					await settleDelayed(tab);
					for (const land of tab.page.abandoned.splice(0)) land();
					await settleDelayed(tab);
				}
				if ([...owed].some(([label, text]) => server.text(label) !== text)) found.add('overruled');
				if (replacedUnseen) found.add('replacedUnseen');
				if (open.some(({ editor }) => editor.status.unsaved || editor.status.conflict)) found.add('stuck');
				return found;
			}
			for (const [user, file] of [
				['bob', 'budget'],
				['ada', 'another sheet'],
			]) {
				const stranger = openPage(user, file);
				await stranger.ready;
				if (stranger.editor.status.offers > 0) found.add('offeredToStrangers');
			}

			const settle = async (tab: Tab) => {
				for (let round = 0; round < 6; round++) {
					void tab.editor.save();
					await microtasks();
					tab.page.wire?.answer();
					await microtasks();
					look(tab);
					conflicts();
					if (!tab.editor.status.conflict) continue;
					void keepMine(tab);
					await microtasks();
					tab.page.wire?.answer();
					await microtasks();
					look(tab);
					if (!tab.editor.status.conflict || round < 3) continue;
					giveUp(tab);
					await tab.editor.takeTheirs();
				}
			};
			for (const tab of open) await settle(tab);
			check();
			open.splice(0, open.length, openPage());
			const [last] = open;
			await last.ready;
			look(last);
			for (let round = 0; round < 6 && last.editor.status.offers > 0; round++) {
				last.editor.recover();
				await settle(last);
			}
			check();
			const { unsaved, conflict, offers } = last.editor.status;
			if (unsaved || conflict || offers > 0) found.add('stuck');
			return found;
		},
	};
}

/** Runs every order of up to `steps` actions, each in a world of its own, and counts what went wrong. */
export async function everyOrder(create: SheetEditorFactory, situation: Situation): Promise<Findings> {
	const total: Findings = {
		orders: 0,
		lost: 0,
		overruled: 0,
		replacedUnseen: 0,
		conflictWithNobody: 0,
		conflictWithoutOverlap: 0,
		offeredToStrangers: 0,
		stuck: 0,
		shortest: {},
	};
	let level: string[][] = [[]];
	for (let length = 0; length <= situation.steps; length++) {
		const next: string[][] = [];
		for (const order of level) {
			const world = createWorld(create, situation);
			await world.ready();
			for (const action of order) await world.run(action);
			if (length < situation.steps) for (const action of Object.keys(world.actions())) next.push([...order, action]);
			for (const finding of await world.findings()) {
				total[finding]++;
				total.shortest[finding] ??= order.join(', then ');
			}
			total.orders++;
		}
		level = next;
	}
	return total;
}
