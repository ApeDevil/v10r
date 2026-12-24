export type GraphErrorKind =
	| 'authentication'
	| 'syntax'
	| 'constraint'
	| 'timeout'
	| 'unavailable'
	| 'malformed'
	| 'unknown';

export class GraphError extends Error {
	constructor(
		readonly kind: GraphErrorKind,
		readonly outcomeKnown: boolean,
		readonly code?: string,
	) {
		super(`Graph statement failed: ${kind}${code ? ` (${code})` : ''}`);
		this.name = 'GraphError';
	}
}

export interface GraphSettings {
	url: string;
	user: string;
	password: string;
	database?: string;
	timeoutMs?: number;
}

const KIND_BY_CODE: [prefix: string, kind: GraphErrorKind][] = [
	['Neo.ClientError.Security.', 'authentication'],
	['Neo.ClientError.Statement.', 'syntax'],
	['Neo.ClientError.Schema.ConstraintValidationFailed', 'constraint'],
	['Neo.ClientError.Transaction.TransactionTimedOut', 'timeout'],
	['Neo.TransientError.', 'unavailable'],
];

const kindOf = (code: string): GraphErrorKind =>
	KIND_BY_CODE.find(([prefix]) => code.startsWith(prefix))?.[1] ?? 'unknown';

function refusalCode(text: string): string | undefined {
	try {
		const code = (JSON.parse(text) as { errors?: { code?: unknown }[] }).errors?.[0]?.code;
		return typeof code === 'string' && /^Neo\.[\w.]+$/.test(code) ? code : undefined;
	} catch {
		return undefined;
	}
}

function rowsOf(text: string): Record<string, unknown>[] {
	let data: { fields?: unknown; values?: unknown } | undefined;
	try {
		data = (JSON.parse(text) as { data?: typeof data }).data;
	} catch {
		throw new GraphError('malformed', false);
	}
	if (data === undefined) return [];
	const { fields, values } = data ?? {};
	if (!Array.isArray(fields) || !Array.isArray(values) || !values.every(Array.isArray))
		throw new GraphError('malformed', false);
	return values.map((row: unknown[]) =>
		Object.fromEntries(fields.map((field, column) => [String(field), row[column]])),
	);
}

export function openGraph({ url, user, password, database = 'neo4j', timeoutMs = 30_000 }: GraphSettings) {
	const address = `${url.replace(/^(neo4j|bolt)(\+s)?:\/\//, 'https://').replace(/\/+$/, '')}/db/${encodeURIComponent(database)}/query/v2`;
	const authorization = `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;
	const lostAnswer = (error: unknown) =>
		new GraphError(error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'unavailable', false);

	async function run<Row = Record<string, unknown>>(
		cypher: string,
		parameters: Record<string, unknown> = {},
	): Promise<Row[]> {
		if (!url) throw new GraphError('unavailable', true);
		if (!user || !password) throw new GraphError('authentication', true);
		let response: Response;
		let text: string;
		try {
			response = await fetch(address, {
				method: 'POST',
				redirect: 'manual',
				headers: { 'content-type': 'application/json', accept: 'application/json', authorization },
				body: JSON.stringify({
					statement: cypher,
					parameters,
					maxExecutionTime: Math.max(1, Math.ceil(timeoutMs / 1000)),
				}),
				signal: AbortSignal.timeout(timeoutMs),
			});
			text = await response.text();
		} catch (error) {
			throw lostAnswer(error);
		}
		const code = refusalCode(text);
		if (response.status >= 500) throw new GraphError('unavailable', false, code);
		if (code) throw new GraphError(kindOf(code), true, code);
		if (response.status === 401 || response.status === 403) throw new GraphError('authentication', true);
		if (!response.ok) throw new GraphError('unknown', true);
		return rowsOf(text) as Row[];
	}

	return { run };
}
