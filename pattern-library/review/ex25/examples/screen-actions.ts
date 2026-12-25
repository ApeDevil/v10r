import type { PGlite } from '@electric-sql/pglite';

type Outcome = 'completed' | 'failed' | 'unavailable' | 'refused' | 'timed_out';
type Entry = { role: 'user' | 'assistant'; text: string } | { role: 'tool'; name: string; result: string };
interface Result {
	callId: string;
	outcome: Outcome;
	detail?: string;
}
interface SentCall {
	callId: string;
	name: string;
	input: unknown;
}
type Message =
	| { kind: 'ask'; conversation: string; text: string; actions: string[] }
	| { kind: 'results'; conversation: string; results: Result[]; actions: string[] }
	| { kind: 'decide'; conversation: string; callId: string; approve: boolean; actions: string[] };
type Reply =
	| { kind: 'actions'; calls: SentCall[] }
	| ({ kind: 'approval' } & SentCall)
	| { kind: 'done'; text: string }
	| { kind: 'refused'; reason: string };
interface Tool {
	name: string;
	description: string;
	input: object;
}
type Model = (turn: { tools: Tool[]; history: Entry[] }) => Promise<{
	text?: string;
	calls?: { name: string; input: unknown }[];
}>;
interface View {
	panels(): Promise<{ id: string; documentId: string; unsaved: boolean }[]>;
	open?(documentId: string): Promise<void>;
	close?(panelId: string): Promise<void>;
}

interface Step extends SentCall {
	result: string | null;
	waits: 'screen' | 'person' | null;
}
interface Turn {
	history: Entry[];
	steps: Step[];
	questions: number;
	screenActions: number;
	working: boolean;
}

interface Action {
	where: 'server' | 'screen';
	changesData: boolean;
	description: string;
	fields: string[];
}

const CATALOGUE: Record<string, Action> = {
	find_documents: {
		where: 'server',
		changesData: false,
		description: "Finds the person's documents by title",
		fields: ['query'],
	},
	rename_document: {
		where: 'server',
		changesData: true,
		description: 'Renames a document once the person agrees',
		fields: ['id', 'title'],
	},
	open_document: {
		where: 'screen',
		changesData: false,
		description: 'Shows a document on the screen',
		fields: ['id'],
	},
	close_panel: {
		where: 'screen',
		changesData: false,
		description: 'Closes a panel on the screen',
		fields: ['panelId'],
	},
};
const OUTCOMES: Outcome[] = ['completed', 'failed', 'unavailable', 'refused', 'timed_out'];
const MAX_SCREEN_ACTIONS = 6;
const MAX_QUESTIONS = 16;
const MAX_DETAIL = 1_000;
const SCREEN_WAIT_MS = 2_000;

const actionNamed = (name: string): Action | undefined =>
	Object.hasOwn(CATALOGUE, name) ? CATALOGUE[name] : undefined;

function fits(fields: string[], input: unknown): input is Record<string, string> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
	const given = Object.entries(input);
	return (
		given.length === fields.length &&
		given.every(([key, value]) => fields.includes(key) && typeof value === 'string' && value.trim() !== '')
	);
}

async function openActionServer({ db, model }: { db: PGlite; model: Model; now: () => number }) {
	await db.exec(
		'create table if not exists assistant_turn (conversation text primary key, person_id text not null, version int not null, turn jsonb not null)',
	);

	async function load(conversation: string) {
		const { rows } = await db.query<{ person_id: string; version: number; turn: Turn }>(
			'select person_id, version, turn from assistant_turn where conversation = $1',
			[conversation],
		);
		return rows[0];
	}

	async function keep(conversation: string, version: number, turn: Turn): Promise<boolean> {
		const { rows } = await db.query(
			'update assistant_turn set turn = $3, version = version + 1 where conversation = $1 and version = $2 returning 1',
			[conversation, version, JSON.stringify(turn)],
		);
		return rows.length > 0;
	}

	const mayOffer = (turn: Turn, actions: string[]) => (name: string) =>
		CATALOGUE[name]?.where !== 'screen' || (actions.includes(name) && turn.screenActions < MAX_SCREEN_ACTIONS);

	async function begin(personId: string, turn: Turn, name: string, input: unknown, actions: string[]) {
		const step: Step = { callId: crypto.randomUUID(), name: String(name), input, result: null, waits: null };
		const action = actionNamed(name);
		if (!action || !mayOffer(turn, actions)(name)) step.result = 'error: this tool is not available';
		else if (!fits(action.fields, input)) step.result = 'error: the input does not fit';
		else if (action.where === 'screen') {
			turn.screenActions++;
			step.waits = 'screen';
		} else if (action.changesData) {
			const { rows } = await db.query('select 1 from document where id = $1 and owner_id = $2', [input.id, personId]);
			if (rows.length > 0) step.waits = 'person';
			else step.result = 'error: no such document';
		} else {
			const { rows } = await db.query(
				'select id, title from document where owner_id = $1 and position(lower($2) in lower(title)) > 0 order by title, id limit 50',
				[personId, input.query],
			);
			step.result = JSON.stringify(rows);
		}
		return step;
	}

	function pause(turn: Turn): Reply | null {
		const sent = turn.steps.filter(({ waits }) => waits === 'screen');
		if (sent.length > 0) {
			return { kind: 'actions', calls: sent.map(({ callId, name, input }) => ({ callId, name, input })) };
		}
		const asked = turn.steps.find(({ waits }) => waits === 'person');
		return asked ? { kind: 'approval', callId: asked.callId, name: asked.name, input: asked.input } : null;
	}

	function settle(turn: Turn) {
		for (const { name, result } of turn.steps) {
			turn.history.push({ role: 'tool', name, result: result ?? 'error: given up, the person asked something else' });
		}
		turn.steps = [];
	}

	async function proceed(personId: string, turn: Turn, actions: string[]): Promise<Reply> {
		for (;;) {
			const waiting = pause(turn);
			if (waiting) return waiting;
			settle(turn);
			if (turn.questions >= MAX_QUESTIONS) return { kind: 'done', text: 'Stopped: too many steps.' };
			turn.questions++;
			const tools = Object.entries(CATALOGUE)
				.filter(([name]) => mayOffer(turn, actions)(name))
				.map(([name, { description, fields }]) => ({
					name,
					description,
					input: {
						type: 'object',
						properties: Object.fromEntries(fields.map((field) => [field, { type: 'string' }])),
						required: fields,
						additionalProperties: false,
					},
				}));
			const { text = '', calls = [] } = await model({ tools, history: structuredClone(turn.history) });
			if (calls.length === 0) {
				turn.history.push({ role: 'assistant', text });
				return { kind: 'done', text };
			}
			if (text) turn.history.push({ role: 'assistant', text });
			for (const { name, input } of calls) turn.steps.push(await begin(personId, turn, name, input, actions));
		}
	}

	const refused = (reason: string): Reply => ({ kind: 'refused', reason });

	async function work(personId: string, message: Message, version: number, turn: Turn): Promise<Reply> {
		const reply = await proceed(personId, turn, message.actions).catch(
			(): Reply => ({ kind: 'done', text: 'The assistant is not available.' }),
		);
		turn.working = false;
		return (await keep(message.conversation, version, turn)) ? reply : refused('something else was asked meanwhile');
	}

	return {
		async handle(personId: string, message: Message): Promise<Reply> {
			const { conversation, kind } = message;
			if (kind === 'ask') {
				await db.query(
					'insert into assistant_turn (conversation, person_id, version, turn) values ($1, $2, 0, $3) on conflict do nothing',
					[
						conversation,
						personId,
						JSON.stringify({ history: [], steps: [], questions: 0, screenActions: 0, working: false }),
					],
				);
			}
			const known = await load(conversation);
			if (!known || known.person_id !== personId) return refused('no such conversation');
			const { version, turn } = known;
			if (kind === 'ask') {
				settle(turn);
				turn.history.push({ role: 'user', text: message.text });
				Object.assign(turn, { questions: 0, screenActions: 0, working: true });
				if (!(await keep(conversation, version, turn))) return refused('something else was asked meanwhile');
				return work(personId, message, version + 1, turn);
			}
			if (turn.working) return refused('nothing is open');
			if (kind === 'results') {
				const ids = new Set(message.results.map(({ callId }) => callId));
				const open = turn.steps.filter(({ callId, waits }) => waits === 'screen' && ids.has(callId));
				if (open.length === 0 || open.length !== message.results.length) return refused('not an open screen action');
				for (const step of open) {
					const said = message.results.find(({ callId }) => callId === step.callId);
					const outcome = OUTCOMES.find((one) => one === said?.outcome) ?? 'failed';
					const detail = typeof said?.detail === 'string' ? said.detail.slice(0, MAX_DETAIL) : undefined;
					step.waits = null;
					step.result = JSON.stringify({ outcome, detail });
				}
				turn.working = true;
				if (!(await keep(conversation, version, turn))) return refused('already counted');
				return work(personId, message, version + 1, turn);
			}
			const waiting = pause(turn);
			const step = turn.steps.find(({ callId, waits }) => waits === 'person' && callId === message.callId);
			if (!step || waiting?.kind !== 'approval' || waiting.callId !== step.callId) {
				return refused('no such decision is open');
			}
			step.waits = null;
			step.result = message.approve === true ? 'unknown: interrupted' : 'declined by the person';
			turn.working = true;
			if (!(await keep(conversation, version, turn))) return refused('already decided');
			if (message.approve === true) {
				const { id, title } = step.input as { id: string; title: string };
				const { rows } = await db.query('update document set title = $3 where id = $1 and owner_id = $2 returning 1', [
					id,
					personId,
					title,
				]);
				step.result = rows.length > 0 ? 'renamed' : 'error: no such document';
			}
			return work(personId, message, version + 1, turn);
		},
	};
}

export function openScreen({ post, view }: { post: (message: Message) => Promise<Reply>; view: View }) {
	const conversation = crypto.randomUUID();
	const actions = () => [...(view.open ? ['open_document'] : []), ...(view.close ? ['close_panel'] : [])];

	async function act({ name, input }: SentCall): Promise<Omit<Result, 'callId'>> {
		const fields = actionNamed(name)?.fields ?? [];
		if (!actions().includes(name)) return { outcome: 'unavailable' };
		if (!fits(fields, input)) return { outcome: 'refused', detail: 'the input does not fit' };
		if (name === 'open_document') {
			const { id = '' } = input;
			await view.open?.(id);
			const shown = (await view.panels()).some(({ documentId }) => documentId === id);
			return shown ? { outcome: 'completed' } : { outcome: 'failed', detail: 'the document is not on the screen' };
		}
		const { panelId = '' } = input;
		const panel = (await view.panels()).find(({ id }) => id === panelId);
		if (!panel) return { outcome: 'failed', detail: 'no such panel' };
		if (panel.unsaved) return { outcome: 'refused', detail: 'the panel has unsaved changes' };
		await view.close?.(panelId);
		const gone = !(await view.panels()).some(({ id }) => id === panelId);
		return gone ? { outcome: 'completed' } : { outcome: 'failed', detail: 'the panel is still there' };
	}

	async function run(call: SentCall): Promise<Result> {
		const late = Promise.withResolvers<{ outcome: Outcome }>();
		const timer = setTimeout(() => late.resolve({ outcome: 'timed_out' }), SCREEN_WAIT_MS);
		const settled = act(call).catch((error) => ({
			outcome: 'failed' as const,
			detail: String(error?.message ?? error).slice(0, MAX_DETAIL),
		}));
		const result = await Promise.race([settled, late.promise]);
		clearTimeout(timer);
		return { callId: call.callId, ...result };
	}

	async function follow(first: Promise<Reply>) {
		let reply = await first;
		while (reply.kind === 'actions') {
			const results: Result[] = [];
			for (const call of reply.calls) results.push(await run(call));
			reply = await post({ kind: 'results', conversation, results, actions: actions() });
		}
		if (reply.kind === 'approval') {
			const { callId, name, input } = reply;
			return { approval: { callId, name, input } };
		}
		return { text: reply.kind === 'done' ? reply.text : reply.reason };
	}

	return {
		ask: (text: string) => follow(post({ kind: 'ask', conversation, text, actions: actions() })),
		decide: (callId: string, approve: boolean) =>
			follow(post({ kind: 'decide', conversation, callId, approve, actions: actions() })),
	};
}

export { openActionServer as openServer };
