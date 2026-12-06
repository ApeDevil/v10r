import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { create } from 'altcha-lib/frameworks/sveltekit';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { ALTCHA_HMAC_KEY, BOT_DETECTION_MODE } from './config';
import { allowed, denied } from './decision';
import type { Decision } from './types';

/**
 * Upstash-backed replay store. ALTCHA records each consumed challenge
 * signature so a stolen / replayed payload is rejected on the second use.
 * Store TTL is set via Redis EX so entries auto-expire after the challenge
 * window — no manual sweep needed.
 *
 * Every consumed signature is also remembered in process memory for the same
 * window. When Redis is unconfigured, out of quota or unreachable, the store
 * answers from that copy instead of throwing — a throw here surfaced as
 * "Invalid captcha payload" and refused every captcha-guarded form, sign-in
 * included. Per-instance replay protection during an outage beats none, and
 * beats refusing everyone.
 */
const REPLAY_KEY_PREFIX = 'altcha:nonce:';
const REPLAY_TTL_SECONDS = 10 * 60;
const LOCAL_REPLAY_MAX = 20_000;
/** Signature → epoch ms it may be forgotten. Insertion order is expiry order. */
const localReplays = new Map<string, number>();

function rememberLocally(key: string): void {
	const now = Date.now();
	localReplays.set(key, now + REPLAY_TTL_SECONDS * 1000);
	for (const [k, expiresAt] of localReplays) {
		if (localReplays.size <= LOCAL_REPLAY_MAX && expiresAt > now) break;
		localReplays.delete(k);
	}
}

function seenLocally(key: string): true | null {
	return (localReplays.get(key) ?? 0) > Date.now() ? true : null;
}

const replayStore = {
	async get(key: string) {
		if (!redis) return seenLocally(key);
		try {
			return (await redis.get(`${REPLAY_KEY_PREFIX}${key}`)) ?? seenLocally(key);
		} catch (err) {
			logRepeatedFailure(
				'altcha:replay-read',
				() => `[altcha] replay check is local only, Redis unavailable ${describeFailure(err)}`,
			);
			return seenLocally(key);
		}
	},
	async set(key: string, _value: boolean) {
		rememberLocally(key);
		if (!redis) return;
		try {
			await redis.set(`${REPLAY_KEY_PREFIX}${key}`, '1', { ex: REPLAY_TTL_SECONDS });
		} catch (err) {
			logRepeatedFailure(
				'altcha:replay-write',
				() => `[altcha] replay recorded locally only, Redis unavailable ${describeFailure(err)}`,
			);
		}
	},
};

const altcha = ALTCHA_HMAC_KEY
	? create({
			hmacSignatureSecret: ALTCHA_HMAC_KEY,
			deriveKey,
			createChallengeParameters: () => ({
				algorithm: 'PBKDF2/SHA-256',
				cost: 100_000,
			}),
			store: replayStore,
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

async function verifyAltchaInternal(payload: string | null): Promise<Decision> {
	if (!payload) return denied('altcha', 'Missing captcha solution', 400);
	if (!altcha || !ALTCHA_HMAC_KEY) {
		console.error('[altcha] ALTCHA_HMAC_KEY not configured');
		return denied('altcha', 'Captcha not configured', 403);
	}

	try {
		const result = await altcha.verify(payload, deriveKey, ALTCHA_HMAC_KEY, undefined, replayStore);
		if (result.error || !result.verification?.verified) {
			return denied('altcha', result.error ?? 'Invalid or replayed captcha', 403);
		}
		return allowed;
	} catch {
		return denied('altcha', 'Invalid captcha payload', 400);
	}
}

/**
 * Verify an ALTCHA solution payload (string).
 *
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
