import { isBot } from '#lib/analytics/collect-policy.ts';
import { classifyBot } from '#lib/server/analytics/index.ts';
import type { CallerClass } from './resource-allowances';

/** Only what the server itself established for this request; nothing a client asserts about an account. */
export interface CallerEvidence {
	user: { id: string; banned?: boolean | null } | null;
	session: { userId: string } | null;
	userAgent: string;
	addressKey: string;
}

export interface Caller {
	callerClass: CallerClass;
	accountId: string | null;
	addressKey: string;
}

/**
 * A validated session makes a `registered` caller; anything short of one (no cookie, a forged or
 * expired cookie, a session that names another user) falls back to `public`, never to an error.
 * A self-declared automated client without an account is a `crawler`, except a user-driven agent
 * fetching for a person right now, which shares the `public` allowance.
 */
export function resolveCaller({ user, session, userAgent, addressKey }: CallerEvidence): Caller {
	const validated = user !== null && session !== null && session.userId === user.id;
	if (validated && user.banned) return { callerClass: 'suspended', accountId: user.id, addressKey };
	if (validated) return { callerClass: 'registered', accountId: user.id, addressKey };
	if (isBot(userAgent) && classifyBot(userAgent).category !== 'ai_agent') {
		return { callerClass: 'crawler', accountId: null, addressKey };
	}
	return { callerClass: 'public', accountId: null, addressKey };
}
