export interface Order {
	id: string;
	item: string;
}
export interface Parts {
	saveOrder(order: Order): Promise<void>;
	loadOrder(id: string): Promise<Order | null>;
	lookups: { name: string; run(id: string): Promise<unknown> }[];
	effects: { name: string; run(order: Order): Promise<void> }[];
	isStaff(request: Request): Promise<boolean | undefined>;
	keepAlive(promise: Promise<unknown>): void;
	log(line: string): void;
}
type Step = <T>(name: string, work: () => Promise<T>) => Promise<T>;

const MOST_STEPS = 64;
const tenth = (ms: number) => Math.round(ms * 10) / 10;

function startClock() {
	const started = performance.now();
	const steps = new Map<string, number>();
	const spans: [from: number, to: number][] = [];
	const unused = (wanted: string, copy = 1): string => {
		const name = copy === 1 ? wanted : `${wanted}-${copy}`;
		return steps.has(name) || name === 'total' || name === 'unattributed' ? unused(wanted, copy + 1) : name;
	};
	const explained = () => {
		let [sum, end] = [0, 0];
		for (const [from, to] of spans.sort(([one], [other]) => one - other)) {
			sum += Math.max(0, to - Math.max(from, end));
			end = Math.max(end, to);
		}
		return sum;
	};
	const step: Step = async (name, work) => {
		const from = performance.now();
		try {
			return await work();
		} finally {
			const to = performance.now();
			spans.push([from, to]);
			if (steps.size < MOST_STEPS) steps.set(unused(name.replace(/[^\w-]/g, '_').slice(0, 40) || 'step'), to - from);
		}
	};
	const header = (detailed: boolean) => {
		const total = performance.now() - started;
		const named = [...steps].map(([name, ms]) => `${name};dur=${tenth(ms)}`);
		const detail = detailed ? [...named, `unattributed;dur=${tenth(Math.max(0, total - explained()))}`] : [];
		return [...detail, `total;dur=${tenth(total)}`].join(', ');
	};
	return { step, header };
}

async function readOrder(request: Request): Promise<Order | null> {
	const body = await request.json().catch(() => null);
	const isText = (value: unknown) => typeof value === 'string' && value !== '';
	return isText(body?.id) && isText(body?.item) ? { id: body.id, item: body.item } : null;
}

function idIn(pathname: string): string | null {
	try {
		return decodeURIComponent(/^\/orders\/([^/]+)$/.exec(pathname)?.[1] ?? '') || null;
	} catch {
		return null;
	}
}

export function createApp(parts: Parts): (request: Request) => Promise<Response> {
	function afterwards(name: string, work: () => Promise<unknown>): void {
		const started = new Promise((done) => setImmediate(done)).then(work);
		parts.keepAlive(
			started.catch((error) => parts.log(`effect ${name} failed: ${error instanceof Error ? error.name : 'unknown'}`)),
		);
	}

	async function answer(request: Request, step: Step): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (request.method === 'GET' && pathname === '/catalog') {
			return Response.json({ items: [] }, { headers: { 'Cache-Control': 'public, s-maxage=60' } });
		}
		if (request.method === 'POST' && pathname === '/orders') {
			const order = await readOrder(request);
			if (!order) return Response.json({ error: 'id and item are needed' }, { status: 400 });
			await step('save', () => parts.saveOrder(order));
			for (const { name, run } of parts.effects) afterwards(name, () => run(order));
			return Response.json(order, { status: 201 });
		}
		const id = request.method === 'GET' ? idIn(pathname) : null;
		if (id === null) return Response.json({ error: 'not found' }, { status: 404 });
		const order = await step('load', () => parts.loadOrder(id));
		if (!order) return Response.json({ error: 'not found' }, { status: 404 });
		const found = await Promise.all(
			parts.lookups.map(async ({ name, run }) => [name, await step(name, async () => run(order.id)).catch(() => null)]),
		);
		return Response.json({ order, lookups: Object.fromEntries(found) });
	}

	return async (request) => {
		const clock = startClock();
		const staff = (async () => (await parts.isStaff(request)) === true)().catch(() => false);
		const response = await answer(request, clock.step).catch(() =>
			Response.json({ error: 'internal error' }, { status: 500 }),
		);
		const stored = /\b(?:public|s-maxage)\b/.test(response.headers.get('Cache-Control') ?? '');
		const detailed = (await staff) && !stored;
		response.headers.set('Server-Timing', clock.header(detailed));
		return response;
	};
}
