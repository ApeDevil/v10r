import { Redis, type RedisConfigNodejs, type Requester, type UpstashRequest } from '@upstash/redis';
import { UPSTASH_REDIS_REST_TOKEN, UPSTASH_REDIS_REST_URL } from '$app/env/private';

export const REDIS_REQUEST_TIMEOUT_MS = 2_000;
export const REDIS_SUSPEND_TRANSIENT_MS = 30_000;
export const REDIS_SUSPEND_REFUSED_MS = 60_000;
export const REDIS_SUSPEND_QUOTA_MS = 10 * 60_000;
export const REDIS_SUSPEND_CONFIGURATION_MS = 10 * 60_000;
export const REDIS_SUSPEND_MAX_MS = 60 * 60_000;

export type RedisFailureKind = 'quota' | 'configuration' | 'transient' | 'refused' | 'command';
export type RedisLane = 'read' | 'write';

const COOL_DOWN_MS: Record<Exclude<RedisFailureKind, 'command'>, number> = {
	transient: REDIS_SUSPEND_TRANSIENT_MS,
	refused: REDIS_SUSPEND_REFUSED_MS,
	quota: REDIS_SUSPEND_QUOTA_MS,
	configuration: REDIS_SUSPEND_CONFIGURATION_MS,
};

export class RedisSuspendedError extends Error {
	readonly retryAt: number;
	constructor(retryAt: number) {
		super(`Upstash Redis suspended in this process until ${new Date(retryAt).toISOString()}`);
		this.name = 'RedisSuspendedError';
		this.retryAt = retryAt;
	}
}

const QUOTA_FAILURE = /limit exceeded|max (?:daily|monthly)|quota|bandwidth|too many requests|\b429\b/i;
const CONFIGURATION_FAILURE =
	/unauthori[sz]ed|forbidden|\b40[13]\b|WRONGPASS|NOAUTH|NOPERM|invalid (?:token|password|credentials|url)|database (?:not found|does not exist)|UrlError/i;
const TRANSIENT_FAILURE =
	/fetch failed|network|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|timeout|timed out|aborted|TimeoutError|AbortError|UpstashJSONParseError|\b5\d\d\b/i;
const COMMAND_FAILURE =
	/^(?:\w+ )?(?:WRONGTYPE|NOSCRIPT|BUSYKEY|BUSYGROUP|NOGROUP|EXECABORT|ERR (?:wrong number of arguments|syntax error|value is not|unknown (?:command|subcommand)|invalid (?:expire|cursor|argument|stream)|index out of range|no such key|increment or decrement|bit offset|hash value|min or max|offset is out of range|Error running script|user_script))/i;

export function serverWords(err: unknown): string {
	const raw = err instanceof Error ? `${err.name} ${err.message}` : String(err);
	return raw.split(', command was:')[0];
}

export function classifyRedisFailure(err: unknown): RedisFailureKind {
	const text = serverWords(err);
	if (QUOTA_FAILURE.test(text)) return 'quota';
	if (CONFIGURATION_FAILURE.test(text)) return 'configuration';
	if (err instanceof TypeError || TRANSIENT_FAILURE.test(text)) return 'transient';
	if (COMMAND_FAILURE.test(text)) return 'command';
	return 'refused';
}

const READ_COMMANDS = new Set([
	'bitcount',
	'dbsize',
	'echo',
	'eval_ro',
	'evalsha_ro',
	'exists',
	'get',
	'getbit',
	'getrange',
	'hexists',
	'hget',
	'hgetall',
	'hkeys',
	'hlen',
	'hmget',
	'hscan',
	'hvals',
	'info',
	'json.get',
	'keys',
	'lindex',
	'llen',
	'lpos',
	'lrange',
	'mget',
	'pfcount',
	'ping',
	'pttl',
	'scan',
	'scard',
	'sismember',
	'smembers',
	'srandmember',
	'sscan',
	'strlen',
	'time',
	'ttl',
	'type',
	'zcard',
	'zcount',
	'zrange',
	'zrangebyscore',
	'zrank',
	'zscan',
	'zscore',
]);

function commandName(command: unknown): string {
	return Array.isArray(command) ? String(command[0]).toLowerCase() : '';
}

export function redisLaneOf(req: UpstashRequest): RedisLane {
	const body = req.body;
	if (!Array.isArray(body) || body.length === 0) return 'write';
	const commands = Array.isArray(body[0]) ? body : [body];
	return commands.every((command) => READ_COMMANDS.has(commandName(command))) ? 'read' : 'write';
}

function answeredErrors(response: unknown): unknown[] {
	const entries = Array.isArray(response) ? response : [response];
	return entries.flatMap((entry) => {
		const error = (entry as { error?: unknown } | null)?.error;
		return typeof error === 'string' && error.length > 0 ? [new Error(error)] : [];
	});
}

export interface RedisGuardCounts {
	sent: number;
	refusedLocally: number;
	probes: number;
	suspensions: number;
}

export interface RedisGuard {
	wrap(inner: Requester): Requester;
	suspendedUntil(lane?: RedisLane): number | null;
	/** What the last failure was while the guard has not yet healed through a probe. */
	refusal(): Exclude<RedisFailureKind, 'command'> | null;
	resume(): void;
	counts(): RedisGuardCounts;
}

type Scope = 'all' | 'write';

export function createRedisGuard(now = () => Date.now(), log = (line: string) => console.error(line)): RedisGuard {
	let until = 0;
	let scope: Scope = 'all';
	let strikes = 0;
	let lastKind: Exclude<RedisFailureKind, 'command'> | null = null;
	let probing = false;
	let counts: RedisGuardCounts = { sent: 0, refusedLocally: 0, probes: 0, suspensions: 0 };

	const covers = (lane: RedisLane) => scope === 'all' || lane === 'write';
	const recovering = () => strikes > 0;

	function suspendedUntil(lane: RedisLane = 'read'): number | null {
		if (!recovering() || !covers(lane)) return null;
		if (until > now()) return until;
		return probing ? now() + 1 : null;
	}

	function fail(kind: Exclude<RedisFailureKind, 'command'>, lane: RedisLane, err: unknown): void {
		const widened: Scope = kind === 'transient' || kind === 'configuration' || lane === 'read' ? 'all' : 'write';
		if (until > now()) {
			if (widened === 'all') scope = 'all';
			return;
		}
		strikes++;
		lastKind = kind;
		scope = widened;
		const ms = Math.min(COOL_DOWN_MS[kind] * 2 ** (strikes - 1), REDIS_SUSPEND_MAX_MS);
		until = now() + ms;
		counts.suspensions++;
		log(
			`[cache] Upstash Redis ${kind} (${serverWords(err).slice(0, 160)}) — ${scope === 'all' ? 'all commands' : 'writes'} ` +
				`skipped for ${Math.round(ms / 1000)} s (failure ${strikes}); caches miss, limiters run locally`,
		);
	}

	function heal(probe: boolean): void {
		if (probe) {
			strikes = 0;
			lastKind = null;
			until = 0;
			scope = 'all';
		}
	}

	return {
		wrap(inner) {
			return {
				get readYourWrites() {
					return inner.readYourWrites;
				},
				set readYourWrites(value) {
					inner.readYourWrites = value;
				},
				get upstashSyncToken() {
					return inner.upstashSyncToken;
				},
				set upstashSyncToken(value) {
					inner.upstashSyncToken = value;
				},
				async request<TResult>(req: UpstashRequest) {
					const lane = redisLaneOf(req);
					const blockedUntil = suspendedUntil(lane);
					if (blockedUntil !== null) {
						counts.refusedLocally++;
						throw new RedisSuspendedError(blockedUntil);
					}
					const probe = recovering() && covers(lane);
					if (probe) {
						probing = true;
						counts.probes++;
					}
					counts.sent++;
					try {
						const response = await inner.request<TResult>(req);
						const failure = answeredErrors(response)
							.map((err) => ({ err, kind: classifyRedisFailure(err) }))
							.find(({ kind }) => kind !== 'command');
						if (failure) fail(failure.kind as Exclude<RedisFailureKind, 'command'>, lane, failure.err);
						else heal(probe);
						return response;
					} catch (err) {
						const kind = classifyRedisFailure(err);
						if (kind === 'command') heal(probe);
						else fail(kind, lane, err);
						throw err;
					} finally {
						if (probe) probing = false;
					}
				},
			};
		},
		suspendedUntil,
		refusal: () => (recovering() ? lastKind : null),
		resume() {
			until = 0;
			strikes = 0;
			lastKind = null;
			scope = 'all';
			probing = false;
			counts = { sent: 0, refusedLocally: 0, probes: 0, suspensions: 0 };
		},
		counts: () => ({ ...counts }),
	};
}

const processGuard = createRedisGuard();

export const guardRequester = (inner: Requester): Requester => processGuard.wrap(inner);
export const redisSuspendedUntil = (lane: RedisLane = 'read'): number | null => processGuard.suspendedUntil(lane);
export const resumeRedis = (): void => processGuard.resume();
export const redisRefusal = (): Exclude<RedisFailureKind, 'command'> | null => processGuard.refusal();

class GuardedRedis extends Redis {
	constructor(config: RedisConfigNodejs) {
		super(config);
		this.client = guardRequester(this.client);
	}
}

function createRedis(): Redis | null {
	const url = UPSTASH_REDIS_REST_URL;
	const token = UPSTASH_REDIS_REST_TOKEN;
	if (!url || !token) return null;
	return new GuardedRedis({
		url,
		token,
		retry: { retries: 1, backoff: () => 50 },
		enableAutoPipelining: false,
		signal: () => AbortSignal.timeout(REDIS_REQUEST_TIMEOUT_MS),
	});
}

export const redis: Redis | null = createRedis();
