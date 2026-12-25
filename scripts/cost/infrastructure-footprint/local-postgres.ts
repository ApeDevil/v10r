import { readFileSync } from 'node:fs';
import { PGlite, type PGliteInterface, type Results } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';

interface Statement {
	query: string;
	params: unknown[];
}

type HoldSession = () => Promise<() => void>;

const AUTHENTICATED = Uint8Array.of(0x52, 0, 0, 0, 8, 0, 0, 0, 0);
const READY = Uint8Array.of(0x5a, 0, 0, 0, 5, 0x49);
const PASSWORD = 0x70;
const EXECUTE = 0x45;
const TERMINATE = 0x58;
const READY_FOR_QUERY = 0x5a;
const IDLE = 0x49;

/** The transaction state a finished batch of answers ends in, or null while more is to come. */
function transactionState(answer: Uint8Array): number | null {
	const at = answer.length - READY.length;
	return at >= 0 && answer[at] === READY_FOR_QUERY && answer[at + 4] === 5 ? answer[at + 5] : null;
}

/** The part of a browser `WebSocket` that Neon's driver uses, with Postgres at the other end. */
class PostgresSocket extends EventTarget {
	readyState = 1;
	binaryType = 'arraybuffer';
	#waiting = Buffer.alloc(0);
	#started = false;
	#release: (() => void) | null = null;
	#work: Promise<void> = Promise.resolve();
	readonly #client: PGlite;
	readonly #holdSession: HoldSession;
	readonly #counted: SocketWork;

	constructor(client: PGlite, holdSession: HoldSession, counted: SocketWork) {
		super();
		this.#client = client;
		this.#holdSession = holdSession;
		this.#counted = counted;
		setTimeout(() => this.dispatchEvent(new Event('open')));
	}

	send(data: ArrayBuffer | Uint8Array): void {
		const bytes = Buffer.from(new Uint8Array(data));
		this.#work = this.#work.then(() => this.#receive(bytes));
	}

	close(): void {
		this.readyState = 3;
		void this.#work.then(() => {
			this.#release?.();
			this.#release = null;
			this.dispatchEvent(new Event('close'));
		});
	}

	#answer(bytes: Uint8Array): void {
		if (bytes.length > 0) this.dispatchEvent(new MessageEvent('message', { data: bytes.slice().buffer }));
	}

	async #receive(bytes: Buffer): Promise<void> {
		this.#waiting = Buffer.concat([this.#waiting, bytes]);
		for (;;) {
			const header = this.#started ? 1 : 0;
			if (this.#waiting.length < header + 4) return;
			const length = header + this.#waiting.readUInt32BE(header);
			if (this.#waiting.length < length) return;
			const message = this.#waiting.subarray(0, length);
			this.#waiting = this.#waiting.subarray(length);
			await this.#handle(message);
		}
	}

	async #handle(message: Buffer): Promise<void> {
		if (!this.#started) {
			this.#started = true;
			this.#answer(AUTHENTICATED);
			this.#answer(READY);
			return;
		}
		if (message[0] === PASSWORD) return;
		if (message[0] === TERMINATE) return this.close();
		if (!this.#release) {
			this.#release = await this.#holdSession();
			this.#counted.transactions++;
		}
		if (message[0] === EXECUTE) this.#counted.statements++;
		const answer = await this.#client.execProtocolRaw(Uint8Array.from(message));
		this.#answer(answer);
		if (transactionState(answer) === IDLE) {
			this.#release();
			this.#release = null;
		}
	}
}

/** The two ways Neon's driver reaches Postgres. */
export interface LocalPostgres {
	/** SQL over HTTP: one statement, or a batch as one transaction. */
	answer(request: Request): Promise<Response>;
	/** The Postgres wire protocol over a WebSocket: what an interactive transaction needs. */
	connect(): PostgresSocket;
	/** What came over sockets, which `answer` does not see. */
	readonly overSockets: SocketWork;
}

export interface SocketWork {
	transactions: number;
	/** Statements inside them, without their begin and commit. */
	statements: number;
}

/**
 * Postgres in this process, behind both protocols of Neon's driver. PGlite has one session, so a
 * socket holds it from its first statement until its transaction ends and everybody else waits.
 */
export async function startPostgres(dataDirectory: string, searchPath: string): Promise<LocalPostgres> {
	const client = new PGlite({ loadDataDir: new Blob([readFileSync(dataDirectory)]), extensions: { vector } });
	await client.exec(`SET search_path TO ${searchPath}`);
	const { rows: types } = await client.query<{ oid: number }>('SELECT oid FROM pg_type');
	const parsers = Object.fromEntries(types.map(({ oid }) => [oid, (value: string) => value]));
	const serializers = Object.fromEntries(types.map(({ oid }) => [oid, String]));
	const run = async ({ query, params }: Statement, on: Pick<PGliteInterface, 'query'> = client) => {
		const result: Results<unknown[]> = await on.query(query, params, {
			rowMode: 'array',
			parsers,
			serializers,
		});
		return {
			command: query.trim().split(/\s/, 1)[0].toUpperCase(),
			rowCount: result.affectedRows || result.rows.length,
			rows: result.rows,
			fields: result.fields,
		};
	};

	let last: Promise<void> = Promise.resolve();
	const holdSession: HoldSession = async () => {
		const before = last;
		let release = () => {};
		last = new Promise((done) => {
			release = done;
		});
		await before;
		return release;
	};

	const answer = async (request: Request) => {
		const body = (await request.json()) as Statement | { queries: Statement[] };
		const release = await holdSession();
		try {
			if (!('queries' in body)) return Response.json(await run(body));
			const results = await client.transaction(async (transaction) => {
				const answers = [];
				for (const statement of body.queries) answers.push(await run(statement, transaction));
				return answers;
			});
			return Response.json({ results });
		} catch (error) {
			const { message, code, detail, constraint } = error as Error & Record<string, string | undefined>;
			return Response.json({ message, code, detail, constraint, severity: 'ERROR' }, { status: 400 });
		} finally {
			release();
		}
	};
	const overSockets: SocketWork = { transactions: 0, statements: 0 };
	return { answer, connect: () => new PostgresSocket(client, holdSession, overSockets), overSockets };
}
