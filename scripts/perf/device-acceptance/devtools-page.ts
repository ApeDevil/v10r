interface Answer {
	id?: number;
	method?: string;
	params?: Record<string, unknown>;
	result?: unknown;
	error?: { message: string };
}

export interface BrowserVersion {
	Browser: string;
	'User-Agent': string;
}

export async function browserVersion(endpoint: string): Promise<BrowserVersion> {
	return (await fetch(`${endpoint}/json/version`)).json();
}

export async function tabShowing(endpoint: string, origin: string) {
	const targets: { type: string; url: string; webSocketDebuggerUrl: string }[] = await (
		await fetch(`${endpoint}/json`)
	).json();
	const tabs = targets.filter(({ type, url }) => type === 'page' && new URL(url).origin === origin);
	if (tabs.length !== 1)
		throw new Error(`${tabs.length} tabs show ${origin}; open it in exactly one tab, so that no other tab is touched`);
	return tabs[0].webSocketDebuggerUrl;
}

export class DevtoolsPage {
	#socket: WebSocket;
	#next = 0;
	#waiting = new Map<number, { settle: (value: unknown) => void; fail: (error: Error) => void }>();
	#listeners = new Map<string, ((params: Record<string, unknown>) => void)[]>();

	private constructor(socket: WebSocket) {
		this.#socket = socket;
		socket.addEventListener('message', ({ data }) => this.#receive(JSON.parse(String(data))));
		socket.addEventListener('close', () => {
			for (const { fail } of this.#waiting.values()) fail(new Error('the browser closed the connection'));
			this.#waiting.clear();
		});
	}

	static async open(address: string) {
		const socket = new WebSocket(address);
		await new Promise((resolve, reject) => {
			socket.addEventListener('open', resolve, { once: true });
			socket.addEventListener('error', () => reject(new Error(`no connection to ${address}`)), { once: true });
		});
		return new DevtoolsPage(socket);
	}

	#receive({ id, method, params, result, error }: Answer) {
		if (id !== undefined) {
			const waiting = this.#waiting.get(id);
			this.#waiting.delete(id);
			if (error) waiting?.fail(new Error(error.message));
			else waiting?.settle(result);
		} else if (method) {
			const listeners = this.#listeners.get(method) ?? [];
			this.#listeners.delete(method);
			for (const listener of listeners) listener(params ?? {});
		}
	}

	send<Result = unknown>(method: string, params: Record<string, unknown> = {}): Promise<Result> {
		const id = ++this.#next;
		return new Promise<Result>((settle, fail) => {
			this.#waiting.set(id, { settle: settle as (value: unknown) => void, fail });
			this.#socket.send(JSON.stringify({ id, method, params }));
		});
	}

	next<Params = Record<string, unknown>>(event: string): Promise<Params> {
		return new Promise((resolve) => {
			const listeners = this.#listeners.get(event) ?? [];
			this.#listeners.set(event, [...listeners, (params) => resolve(params as Params)]);
		});
	}

	async run<Result, Input>(work: (input: Input) => Result | Promise<Result>, input: Input): Promise<Result> {
		const { result, exceptionDetails } = await this.send<{
			result: { value: Result };
			exceptionDetails?: { text: string; exception?: { description?: string } };
		}>('Runtime.evaluate', {
			expression: `(${work})(${JSON.stringify(input)})`,
			awaitPromise: true,
			returnByValue: true,
		});
		if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
		return result.value;
	}

	async visit(address: string) {
		const loaded = this.next('Page.loadEventFired');
		const { errorText } = await this.send<{ errorText?: string }>('Page.navigate', { url: address });
		if (errorText) throw new Error(`${errorText} for ${address}`);
		await loaded;
	}

	async traced(categories: string[], work: () => Promise<unknown>): Promise<Buffer> {
		await this.send('Tracing.start', {
			transferMode: 'ReturnAsStream',
			traceConfig: { includedCategories: categories },
		});
		await work();
		const complete = this.next<{ stream: string }>('Tracing.tracingComplete');
		await this.send('Tracing.end');
		const { stream } = await complete;
		const pieces: Buffer[] = [];
		for (let ended = false; !ended; ) {
			const { data, eof, base64Encoded } = await this.send<{ data: string; eof: boolean; base64Encoded?: boolean }>(
				'IO.read',
				{ handle: stream },
			);
			pieces.push(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'));
			ended = eof;
		}
		await this.send('IO.close', { handle: stream });
		return Buffer.concat(pieces);
	}

	close() {
		this.#socket.close();
	}
}
