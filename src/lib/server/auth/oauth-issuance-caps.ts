import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';

export type OAuthIssuance = 'registration' | 'authorization';

export const OAUTH_ISSUANCE_CAPS = {
	registrationsPerDay: 50,
	newAuthorizationsPerDay: 25,
} as const;

export type OAuthIssuanceCapValues = { readonly [K in keyof typeof OAUTH_ISSUANCE_CAPS]: number };

export interface OAuthIssuanceRefusal {
	issuance: OAuthIssuance;
	retryAfterSeconds: number;
}

export interface DailyCounter {
	increment(key: string, expiresInMs: number): Promise<number>;
}

export interface CounterStore {
	incr(key: string): Promise<number>;
	pexpire(key: string, milliseconds: number): Promise<unknown>;
}

const DAY_MS = 86_400_000;
const EXPIRY_GRACE_MS = 60_000;
const REGISTRATION_PATHS = new Set(['/oauth2/register', '/oauth2/create-client']);

export function oauthIssuanceOf(path: string, body: unknown): OAuthIssuance | null {
	if (REGISTRATION_PATHS.has(path)) return 'registration';
	if (path === '/oauth2/consent' && (body as { accept?: unknown } | null | undefined)?.accept === true) {
		return 'authorization';
	}
	return null;
}

export function memoryDailyCounter(now: () => number = Date.now): DailyCounter {
	const counts = new Map<string, { count: number; expiresAt: number }>();
	return {
		async increment(key, expiresInMs) {
			const at = now();
			for (const [stored, entry] of counts) if (entry.expiresAt <= at) counts.delete(stored);
			const count = (counts.get(key)?.count ?? 0) + 1;
			counts.set(key, { count, expiresAt: at + expiresInMs });
			return count;
		},
	};
}

export function sharedDailyCounter(
	store: CounterStore | null,
	fallback: DailyCounter = memoryDailyCounter(),
): DailyCounter {
	return {
		async increment(key, expiresInMs) {
			if (!store) return fallback.increment(key, expiresInMs);
			try {
				const count = await store.incr(key);
				if (count === 1) await store.pexpire(key, expiresInMs);
				return count;
			} catch (err) {
				logRepeatedFailure(
					'auth:oauth-issuance-caps',
					() => `[auth] issuance caps counting in process memory ${describeFailure(err)}`,
				);
				return fallback.increment(key, expiresInMs);
			}
		},
	};
}

export function createOAuthIssuanceCaps(
	counter: DailyCounter,
	caps: OAuthIssuanceCapValues,
	now: () => number = Date.now,
): (path: string, body: unknown) => Promise<OAuthIssuanceRefusal | null> {
	const limits: Record<OAuthIssuance, number> = {
		registration: caps.registrationsPerDay,
		authorization: caps.newAuthorizationsPerDay,
	};
	return async (path, body) => {
		const issuance = oauthIssuanceOf(path, body);
		if (!issuance) return null;
		const at = now();
		const dayEnds = (Math.floor(at / DAY_MS) + 1) * DAY_MS;
		const used = await counter.increment(`oauth-issuance:${issuance}:${dayEnds}`, dayEnds - at + EXPIRY_GRACE_MS);
		if (used <= limits[issuance]) return null;
		return { issuance, retryAfterSeconds: Math.max(1, Math.ceil((dayEnds - at) / 1000)) };
	};
}

export const siteOAuthIssuanceRefusal = createOAuthIssuanceCaps(sharedDailyCounter(redis), OAUTH_ISSUANCE_CAPS);
