import type { Payload } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { create } from 'altcha-lib/frameworks/sveltekit';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { ALTCHA_CHALLENGE_EXPIRY_MS, ALTCHA_HMAC_KEY, BOT_DETECTION_MODE } from './config';
import { allowed, denied } from './decision';
import type { Decision } from './types';

/**
 * One solution, one use. altcha-lib 2.0 asks its store `get`, then `set`, before it verifies: two
 * simultaneous uses both read "unused", and an unsigned payload still writes. So the library only
 * gets the local copy to refuse a known replay cheaply, and a verified challenge is claimed
 * afterwards, atomically (SET NX), by `claimChallenge`.
 *
 * Every claim is also kept in process memory for the same window. When Redis is unconfigured, out
 * of quota or unreachable that copy decides alone, instead of a throw that would refuse every
 * captcha-guarded form, sign-in included.
 */
const REPLAY_KEY_PREFIX = 'altcha:nonce:';
const REPLAY_TTL_SECONDS = 10 * 60;
const LOCAL_REPLAY_MAX = 20_000;
/** Challenge nonce → epoch ms it may be forgotten. Insertion order is expiry order. */
const localReplays = new Map<string, number>();

function rememberLocally(key: string): void {
	const now = Date.now();
	localReplays.set(key, now + REPLAY_TTL_SECONDS * 1000);
	for (const [k, expiresAt] of localReplays) {
		if (localReplays.size <= LOCAL_REPLAY_MAX && expiresAt > now) break;
		localReplays.delete(k);
	}
}

function seenLocally(key: string): boolean {
	return (localReplays.get(key) ?? 0) > Date.now();
}

const knownReplays = {
	get: (key: string) => seenLocally(key) || null,
	set: () => {},
};

/** True for the first claim of a challenge, false for every later one. */
async function claimChallenge(nonce: string): Promise<boolean> {
	if (seenLocally(nonce)) return false;
	rememberLocally(nonce);
	if (!redis) return true;
	try {
		return (await redis.set(`${REPLAY_KEY_PREFIX}${nonce}`, '1', { nx: true, ex: REPLAY_TTL_SECONDS })) !== null;
	} catch (err) {
		logRepeatedFailure(
			'altcha:replay-claim',
			() => `[altcha] replay check is local only, Redis unavailable ${describeFailure(err)}`,
		);
		return true;
	}
}

const altcha = ALTCHA_HMAC_KEY
	? create({
			hmacSignatureSecret: ALTCHA_HMAC_KEY,
			deriveKey,
			createChallengeParameters: () => ({
				algorithm: 'PBKDF2/SHA-256',
				cost: 100_000,
				expiresAt: new Date(Date.now() + ALTCHA_CHALLENGE_EXPIRY_MS),
			}),
			store: knownReplays,
		})
	: null;

export async function altchaChallengeHandler(): Promise<Response> {
	if (!altcha) {
		return new Response(JSON.stringify({ error: { code: 'config_error', message: 'Captcha not configured' } }), {
			status: 500,
			headers: { 'content-type': 'application/json' },
		});
	}
	return altcha.challengeHandler();
}

/** Without an expiry a solution would outlive the record of its use; the library accepts one. */
function expires({ challenge }: Payload): boolean {
	return Number.isFinite(challenge.parameters.expiresAt);
}

/** The library confirms that the key belongs to the challenge; the required prefix is ours to check. */
function meetsDifficulty({ challenge, solution }: Payload): boolean {
	const { keyPrefix } = challenge.parameters;
	return keyPrefix.length > 0 && solution.derivedKey.startsWith(keyPrefix);
}

async function verifyAltchaInternal(payload: string | null): Promise<Decision> {
	if (!payload) return denied('altcha', 'Missing captcha solution', 400);
	if (!altcha || !ALTCHA_HMAC_KEY) {
		console.error('[altcha] ALTCHA_HMAC_KEY not configured');
		return denied('altcha', 'Captcha not configured', 403);
	}

	try {
		const result = await altcha.verify(payload, deriveKey, ALTCHA_HMAC_KEY, undefined, knownReplays);
		if (result.error || !result.verification?.verified) {
			return denied('altcha', result.error ?? 'Invalid or replayed captcha', 403);
		}
		const { payload: solved } = result;
		if (!solved || !('challenge' in solved) || !expires(solved) || !meetsDifficulty(solved)) {
			return denied('altcha', 'Invalid or replayed captcha', 403);
		}
		if (!(await claimChallenge(solved.challenge.parameters.nonce))) {
			return denied('altcha', 'Invalid or replayed captcha', 403);
		}
		return allowed;
	} catch {
		return denied('altcha', 'Invalid captcha payload', 400);
	}
}

/**
 * Honors BOT_DETECTION_MODE:
 * - 'live'    — denials short-circuit the request.
 * - 'dry_run' — denials are logged but converted to allowed (calibration mode).
 * - 'off'     — verification skipped entirely (emergency only).
 */
export async function verifyAltcha(payload: string | undefined | null): Promise<Decision> {
	if (BOT_DETECTION_MODE === 'off') return allowed;
	const result = await verifyAltchaInternal(payload ?? null);
	if (!result.allowed && BOT_DETECTION_MODE === 'dry_run') {
		console.warn(`[altcha] dry_run: would have denied (${result.reason})`);
		return allowed;
	}
	return result;
}
