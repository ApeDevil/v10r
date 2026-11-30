import { NEO4J_DATABASE, NEO4J_PASSWORD, NEO4J_URI, NEO4J_USERNAME } from '$app/env/private';
import { TIMEOUT_MS } from './config';
import { classifyGraphError, Neo4jError } from './errors';

/** Whether a Neo4j instance is configured at all (no instance: nothing can be mirrored). */
export function graphConfigured(): boolean {
	return !!NEO4J_URI;
}

/** Derive HTTPS host from NEO4J_URI (neo4j+s://xxx → https://xxx) */
function getHttpHost(): string {
	if (!NEO4J_URI) throw new Neo4jError('unavailable', 'NEO4J_URI is not set', undefined, true);
	return NEO4J_URI.replace(/^neo4j(\+s)?:\/\//, 'https://');
}

function getDatabase(): string {
	return NEO4J_DATABASE || 'neo4j';
}

/** Base64-encode Basic auth header (memoized — credentials don't change at runtime) */
let cachedAuthHeader: string | undefined;

function getAuthHeader(): string {
	if (cachedAuthHeader) return cachedAuthHeader;
	if (!NEO4J_USERNAME || !NEO4J_PASSWORD) {
		throw new Neo4jError('authentication', 'NEO4J_USERNAME or NEO4J_PASSWORD is not set', undefined, true);
	}
	cachedAuthHeader = `Basic ${btoa(`${NEO4J_USERNAME}:${NEO4J_PASSWORD}`)}`;
	return cachedAuthHeader;
}

interface Neo4jHttpResponse {
	data?: {
		fields: string[];
		values: unknown[][];
	};
	errors?: Array<{
		message: string;
		code: string;
	}>;
	counters?: Record<string, number>;
}

/**
 * Execute a Cypher statement via the Neo4j HTTP Query API.
 *
 * Returns an array of records mapped from columnar {fields, values} format.
 * Uses `Accept: application/json` so integers come as native JS numbers.
 */
export async function cypher<T = Record<string, unknown>>(
	statement: string,
	parameters?: Record<string, unknown>,
	options?: { timeoutMs?: number },
): Promise<T[]> {
	const host = getHttpHost();
	const url = `${host}/db/${getDatabase()}/query/v2`;
	const timeoutMs = options?.timeoutMs ?? TIMEOUT_MS;

	const body: Record<string, unknown> = { statement };
	if (parameters && Object.keys(parameters).length > 0) {
		body.parameters = parameters;
	}

	let response: Response;
	try {
		response = await fetch(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json',
				Authorization: getAuthHeader(),
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (err) {
		if (err instanceof DOMException && err.name === 'TimeoutError') {
			throw new Neo4jError('timeout', `Query timed out after ${timeoutMs}ms`);
		}
		// The driver's text is not kept: it can name the endpoint and its parameters. The request
		// may have reached the server before the connection failed: the outcome is unknown.
		throw new Neo4jError('unavailable', 'Failed to reach Neo4j');
	}

	if (response.status === 401 || response.status === 403) {
		throw new Neo4jError('authentication', 'Invalid Neo4j credentials', undefined, true);
	}

	if (!response.ok) {
		const text = await response.text().catch(() => 'No response body');
		// A 4xx is the server refusing the request; a 5xx may come from a gateway in front of a
		// statement that is still running, so its outcome stays unknown.
		throw new Neo4jError('http', `HTTP ${response.status}: ${text}`, undefined, response.status < 500);
	}

	const result: Neo4jHttpResponse = await response.json().catch(() => {
		throw new Neo4jError('malformed', 'Neo4j returned a response that is not JSON', undefined, true);
	});

	if (result.errors && result.errors.length > 0) {
		const err = result.errors[0];
		throw new Neo4jError(classifyGraphError(err.code), err.message, err.code, true);
	}

	// No data means a write-only query (CREATE, DELETE, etc.)
	if (!result.data) return [];

	const { fields, values } = result.data;
	return values.map((row) => {
		const record: Record<string, unknown> = {};
		for (let i = 0; i < fields.length; i++) {
			record[fields[i]] = row[i];
		}
		return record as T;
	}) as T[];
}

// Public surface — see the note in `store/index.ts`; same shape, same reason.
export { Neo4jError } from './errors';
// The retrieval graph's statements, reached by other domains only through this barrel.
export * from './retrieval/mutations';
export * from './retrieval/queries';
export * from './schema';
export * from './types';
