import { createHmac, randomUUID } from 'node:crypto';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';

export type OAuthIssuance = 'registration' | 'authorization';

export interface OAuthIssuanceLimits {
	readonly issuedPerDay: Readonly<Record<OAuthIssuance, number>>;
	readonly attemptsPerAddressPerHour: number;
	readonly concurrentAdmissions: number;
}

/** Set from measured daily `oauth_client` / `oauth_consent` rows before activation; until then the controls refuse. */
export const MEASURED_OAUTH_ISSUANCE_LIMITS: OAuthIssuanceLimits | null = null;

export type OAuthIssuanceRefusalReason = 'throttled' | 'busy' | 'exhausted' | 'unavailable';

export interface OAuthIssuanceRefusal {
	issuance: OAuthIssuance;
	reason: OAuthIssuanceRefusalReason;
	retryAfterSeconds: number;
}

export interface OAuthIssuanceLease {
	issuance: OAuthIssuance;
	member: string;
	dayStartsAt: number;
}

export type OAuthIssuanceVerdict =
	| { admitted: true; lease: OAuthIssuanceLease }
	| { admitted: false; refusal: OAuthIssuanceRefusal };

export interface OAuthIssuanceTake {
	attemptsKey: string;
	leasesKey: string;
	issuedKey: string;
	now: number;
	attemptsWindowMs: number;
	attemptsLimit: number;
	concurrentLimit: number;
	issuedLimit: number;
	member: string;
	holdMs: number;
}

export type OAuthIssuanceTaken =
	| { outcome: 'taken' }
	| { outcome: 'throttled' | 'busy' | 'exhausted'; retryAfterMs: number };

export interface OAuthIssuanceSettle {
	leasesKey: string;
	issuedKey: string;
	member: string;
	issued: boolean;
	issuedExpiresInMs: number;
}

export interface OAuthIssuanceLedger {
	take(take: OAuthIssuanceTake): Promise<OAuthIssuanceTaken>;
	settle(settle: OAuthIssuanceSettle): Promise<void>;
}

export interface OAuthIssuanceControls {
	readonly enabled: boolean;
	admit(
		path: string,
		body: unknown,
		address: string | null,
		repeatsGivenAuthorization?: () => Promise<boolean>,
	): Promise<OAuthIssuanceVerdict | null>;
	settle(lease: OAuthIssuanceLease, issued: boolean): Promise<void>;
}

export const TAKE_ISSUANCE_SCRIPT = `
local now = tonumber(ARGV[1])
local attempts = redis.call('INCR', KEYS[1])
if attempts == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
if attempts > tonumber(ARGV[3]) then return {1, redis.call('PTTL', KEYS[1])} end
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
local held = redis.call('ZCARD', KEYS[2])
local firstFree = 0
if held > 0 then firstFree = tonumber(redis.call('ZRANGE', KEYS[2], 0, 0, 'WITHSCORES')[2]) - now end
if held >= tonumber(ARGV[4]) then return {2, firstFree} end
local issued = tonumber(redis.call('GET', KEYS[3]) or '0')
if issued >= tonumber(ARGV[5]) then return {3, 0} end
if issued + held >= tonumber(ARGV[5]) then return {2, firstFree} end
redis.call('ZADD', KEYS[2], now + tonumber(ARGV[7]), ARGV[6])
redis.call('PEXPIRE', KEYS[2], ARGV[7])
return {0, 0}
`;

export const SETTLE_ISSUANCE_SCRIPT = `
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
if ARGV[2] == '1' then
  if redis.call('INCR', KEYS[2]) == 1 then redis.call('PEXPIRE', KEYS[2], ARGV[3]) end
end
return removed
`;

const TAKE_OUTCOMES = ['taken', 'throttled', 'busy', 'exhausted'] as const;

export interface IssuanceScriptStore {
	eval(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
}

export function redisOAuthIssuanceLedger(store: IssuanceScriptStore): OAuthIssuanceLedger {
	return {
		async take(take) {
			const answer = await store.eval(
				TAKE_ISSUANCE_SCRIPT,
				[take.attemptsKey, take.leasesKey, take.issuedKey],
				[
					take.now,
					take.attemptsWindowMs,
					take.attemptsLimit,
					take.concurrentLimit,
					take.issuedLimit,
					take.member,
					take.holdMs,
				],
			);
			const [code, wait] = Array.isArray(answer) ? answer.map(Number) : [Number.NaN, 0];
			const outcome = TAKE_OUTCOMES[code];
			if (!outcome) throw new Error(`issuance script answered ${JSON.stringify(answer)}`);
			return outcome === 'taken' ? { outcome } : { outcome, retryAfterMs: Math.max(0, wait) };
		},
		async settle(settle) {
			await store.eval(
				SETTLE_ISSUANCE_SCRIPT,
				[settle.leasesKey, settle.issuedKey],
				[settle.member, settle.issued ? '1' : '0', settle.issuedExpiresInMs],
			);
		},
	};
}

const REGISTRATION_PATHS = new Set(['/oauth2/register', '/oauth2/create-client']);
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const EXPIRY_GRACE_MS = 60_000;
const LEASE_HOLD_MS = 30_000;
const UNAVAILABLE_RETRY_SECONDS = 60;

export function oauthIssuanceOf(path: string, body: unknown): OAuthIssuance | null {
	if (REGISTRATION_PATHS.has(path)) return 'registration';
	if (path === '/oauth2/consent' && (body as { accept?: unknown } | null | undefined)?.accept === true) {
		return 'authorization';
	}
	return null;
}

export function oauthIssuanceControlsEnabled(setting: string | undefined): boolean {
	return setting === 'on';
}

export interface OAuthIssuanceControlsOptions {
	enabled: boolean;
	limits: OAuthIssuanceLimits | null;
	ledger: OAuthIssuanceLedger | null;
	addressKey: string;
	now?: () => number;
}

const issuedKeyOf = (issuance: OAuthIssuance, dayStartsAt: number) =>
	`oauth-issuance:issued:${issuance}:${dayStartsAt}`;
const leasesKeyOf = (issuance: OAuthIssuance) => `oauth-issuance:leases:${issuance}`;
const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

export function createOAuthIssuanceControls({
	enabled,
	limits,
	ledger,
	addressKey,
	now = Date.now,
}: OAuthIssuanceControlsOptions): OAuthIssuanceControls {
	const refuse = (
		issuance: OAuthIssuance,
		reason: OAuthIssuanceRefusalReason,
		retryAfterSeconds: number,
	): OAuthIssuanceVerdict => ({ admitted: false, refusal: { issuance, reason, retryAfterSeconds } });
	const addressBucket = (address: string | null) =>
		createHmac('sha256', addressKey)
			.update(address ?? 'unknown')
			.digest('hex')
			.slice(0, 16);

	return {
		enabled,
		async admit(path, body, address, repeatsGivenAuthorization) {
			if (!enabled) return null;
			const issuance = oauthIssuanceOf(path, body);
			if (!issuance) return null;
			if (issuance === 'authorization' && repeatsGivenAuthorization) {
				const repeat = await repeatsGivenAuthorization().catch(() => false);
				if (repeat) return null;
			}
			if (!limits || !ledger) {
				logRepeatedFailure(
					'auth:oauth-issuance-controls',
					() => `[auth] issuance controls on without ${limits ? 'a shared store' : 'measured limits'}; refusing`,
				);
				return refuse(issuance, 'unavailable', UNAVAILABLE_RETRY_SECONDS);
			}
			const at = now();
			const dayStartsAt = Math.floor(at / DAY_MS) * DAY_MS;
			const hourStartsAt = Math.floor(at / HOUR_MS) * HOUR_MS;
			const member = randomUUID();
			let taken: OAuthIssuanceTaken;
			try {
				taken = await ledger.take({
					attemptsKey: `oauth-issuance:attempts:${issuance}:${addressBucket(address)}:${hourStartsAt}`,
					leasesKey: leasesKeyOf(issuance),
					issuedKey: issuedKeyOf(issuance, dayStartsAt),
					now: at,
					attemptsWindowMs: hourStartsAt + HOUR_MS - at + EXPIRY_GRACE_MS,
					attemptsLimit: limits.attemptsPerAddressPerHour,
					concurrentLimit: limits.concurrentAdmissions,
					issuedLimit: limits.issuedPerDay[issuance],
					member,
					holdMs: LEASE_HOLD_MS,
				});
			} catch (err) {
				logRepeatedFailure(
					'auth:oauth-issuance-controls',
					() => `[auth] issuance controls cannot read the shared store; refusing ${describeFailure(err)}`,
				);
				return refuse(issuance, 'unavailable', UNAVAILABLE_RETRY_SECONDS);
			}
			if (taken.outcome === 'taken') return { admitted: true, lease: { issuance, member, dayStartsAt } };
			if (taken.outcome === 'exhausted') return refuse(issuance, 'exhausted', seconds(dayStartsAt + DAY_MS - at));
			return refuse(issuance, taken.outcome, seconds(taken.retryAfterMs));
		},
		async settle(lease, issued) {
			if (!ledger) return;
			try {
				await ledger.settle({
					leasesKey: leasesKeyOf(lease.issuance),
					issuedKey: issuedKeyOf(lease.issuance, lease.dayStartsAt),
					member: lease.member,
					issued,
					issuedExpiresInMs: lease.dayStartsAt + DAY_MS - now() + EXPIRY_GRACE_MS,
				});
			} catch (err) {
				logRepeatedFailure(
					'auth:oauth-issuance-controls:settle',
					() => `[auth] issuance lease kept until it expires ${describeFailure(err)}`,
				);
			}
		},
	};
}

export function siteOAuthIssuanceControls(setting: string | undefined, addressKey: string): OAuthIssuanceControls {
	return createOAuthIssuanceControls({
		enabled: oauthIssuanceControlsEnabled(setting),
		limits: MEASURED_OAUTH_ISSUANCE_LIMITS,
		ledger: redis ? redisOAuthIssuanceLedger(redis) : null,
		addressKey,
	});
}
