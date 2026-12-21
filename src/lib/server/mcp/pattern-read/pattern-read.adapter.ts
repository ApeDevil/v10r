import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import type { AllowanceCounter, AllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { createInFlightLimit, type InFlightLimit } from '#lib/server/http/in-flight-limit.ts';
import { createLocalLimiter, type Limiter } from '#lib/server/http/rate-limit.ts';
import type { McpServerIdentity } from '#mcp/tool-server.ts';
import { patternRegistryWithExplorer } from '../apps/pattern-explorer.ts';
import { respondToMcpPost } from '../http.adapter.ts';
import { PUBLIC_MCP_INSTRUCTIONS } from '../patterns/tools.ts';
import { publicBuildInfo } from '../server-info.ts';
import { noopMcpObserver } from '../types.ts';
import { PATTERN_READ_ALLOWANCE, type PatternReadAllowance } from './pattern-read-allowance.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const UNAVAILABLE_RETRY_SECONDS = 60;
const BUSY_RETRY_SECONDS = 2;
const TALLY_INTERVAL_MS = 60_000;

export interface PatternReadCaller {
	userId: string;
	clientId: string;
}

export type PatternReadAccess = { ok: true; caller: PatternReadCaller } | { ok: false; response: Response };

export type PatternReadRefusal = 'entry' | 'credential' | 'exhausted' | 'busy' | 'unavailable';

export interface PatternReadEndpointOptions {
	enabled: boolean;
	verifyAccess(request: Request): Promise<PatternReadAccess>;
	ledger: AllowanceLedger | null;
	allowance?: PatternReadAllowance;
	entry?: Limiter;
	inFlight?: InFlightLimit;
	now?: () => number;
	jitter?: () => number;
	report?: (line: string) => void;
}

export type PatternReadEndpoint = (request: Request, address: string) => Promise<Response>;

const EXHAUSTED_SENTENCE: Record<string, string> = {
	client: 'The daily allowance for this application is used up. Other applications of this account are unaffected.',
	'account-minute': 'Too many calls from this account in the last minute.',
	account: 'The daily Pattern MCP allowance for this account is used up.',
	site: 'The Pattern MCP is at its daily capacity for everyone. Public reading stays available at /api/mcp/public.',
};

function refusal(status: number, body: Record<string, unknown>, retryAfterSeconds?: number): Response {
	const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
	if (retryAfterSeconds !== undefined) headers['Retry-After'] = String(Math.max(1, Math.ceil(retryAfterSeconds)));
	return new Response(JSON.stringify(body), { status, headers });
}

function identity(): McpServerIdentity {
	return {
		name: 'v10r-mcp-patterns',
		version: publicBuildInfo().app,
		instructions: PUBLIC_MCP_INSTRUCTIONS,
		meta: publicBuildInfo(),
		cacheScope: 'private',
	};
}

export function allowanceCounters(caller: PatternReadCaller, allowance: PatternReadAllowance): AllowanceCounter[] {
	const account = `mcp-patterns:account:${caller.userId}`;
	return [
		{
			name: 'client',
			key: `mcp-patterns:client:${caller.userId}:${caller.clientId}`,
			limit: allowance.perClientPerDay,
			windowMs: DAY,
		},
		{ name: 'account-minute', key: `${account}:minute`, limit: allowance.perAccountPerMinute, windowMs: MINUTE },
		{ name: 'account', key: `${account}:day`, limit: allowance.perAccountPerDay, windowMs: DAY },
		{ name: 'site', key: 'mcp-patterns:site:day', limit: allowance.sitePerDay, windowMs: DAY },
	];
}

export function refusalTally(write: (line: string) => void, now: () => number) {
	const counts = new Map<PatternReadRefusal, number>();
	let since = now();
	return {
		note(reason: PatternReadRefusal) {
			counts.set(reason, (counts.get(reason) ?? 0) + 1);
			if (now() - since < TALLY_INTERVAL_MS) return;
			write(
				JSON.stringify({
					tag: 'mcp.pattern_read.refused',
					refused: Object.fromEntries(counts),
					windowMs: now() - since,
				}),
			);
			counts.clear();
			since = now();
		},
	};
}

export function createPatternReadEndpoint(options: PatternReadEndpointOptions): PatternReadEndpoint {
	const allowance = options.allowance ?? PATTERN_READ_ALLOWANCE;
	const entry = options.entry ?? createLocalLimiter(allowance.perAddressPerMinute, '1 m');
	const inFlight = options.inFlight ?? createInFlightLimit(allowance.inFlightPerInstance, allowance.inFlightPerAccount);
	const now = options.now ?? Date.now;
	const jitter = options.jitter ?? Math.random;
	const tally = refusalTally(options.report ?? console.warn, now);

	return async (request, address) => {
		if (!options.enabled) return refusal(404, { error: 'not_found' });

		const admitted = await entry.limit(`ip:${normalizeIpKey(address) ?? address}`);
		if (!admitted.success) {
			tally.note('entry');
			return refusal(429, { error: 'rate_limited' }, (admitted.reset - now()) / 1000);
		}

		const access = await options.verifyAccess(request);
		if (!access.ok) {
			tally.note(access.response.status === 503 ? 'unavailable' : 'credential');
			return access.response;
		}

		if (!options.ledger) {
			tally.note('unavailable');
			return refusal(503, { error: 'temporarily_unavailable' }, UNAVAILABLE_RETRY_SECONDS);
		}
		const at = now();
		let verdict: Awaited<ReturnType<AllowanceLedger['charge']>>;
		try {
			verdict = await options.ledger.charge({
				counters: allowanceCounters(access.caller, allowance),
				weight: allowance.callWeight,
				now: at,
			});
		} catch (err) {
			logRepeatedFailure(
				'mcp-pattern-read:ledger',
				() => `[mcp-pattern-read] allowance cannot be charged, refusing ${describeFailure(err)}`,
			);
			tally.note('unavailable');
			return refusal(503, { error: 'temporarily_unavailable' }, UNAVAILABLE_RETRY_SECONDS);
		}
		if (!verdict.charged) {
			tally.note('exhausted');
			const waitMs = verdict.resetAt - at + jitter() * allowance.resetJitterMs;
			return refusal(
				429,
				{ error: 'exhausted', limit: verdict.exhausted, error_description: EXHAUSTED_SENTENCE[verdict.exhausted] },
				waitMs / 1000,
			);
		}

		const leave = inFlight.tryEnter(`user:${access.caller.userId}`);
		if (!leave) {
			tally.note('busy');
			return refusal(503, { error: 'busy' }, BUSY_RETRY_SECONDS);
		}
		try {
			return await respondToMcpPost(
				request,
				patternRegistryWithExplorer(new URL(request.url).origin),
				identity(),
				noopMcpObserver,
			);
		} finally {
			leave();
		}
	};
}
