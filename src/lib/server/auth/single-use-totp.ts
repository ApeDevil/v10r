import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { TWO_FACTOR_ERROR_CODES } from 'better-auth/plugins';
import { SPENT_TOTP_CODE_TTL_MS } from './config';

const VERIFY_TOTP_PATH = '/two-factor/verify-totp';
const TOTP_CODE = /^\d{6}$/;

type ClaimContext = { totpCodeClaim?: string };

function submittedTotpCode(body: unknown): string | null {
	const code = (body as { code?: unknown } | undefined)?.code;
	return typeof code === 'string' && TOTP_CODE.test(code) ? code : null;
}

const isInvalidCode = (returned: unknown) =>
	isAPIError(returned) && returned.body?.code === TWO_FACTOR_ERROR_CODES.INVALID_CODE.code;

/**
 * RFC 6238 §5.2: an accepted code is never accepted again. The library keeps no record of
 * used codes, so the code is claimed before it is checked, and given back only when the
 * library answers that it was wrong. A claim that cannot be stored refuses the verification.
 */
export const singleUseTotp = {
	id: 'single-use-totp',
	hooks: {
		before: [
			{
				matcher: (ctx) => ctx.path === VERIFY_TOTP_PATH && submittedTotpCode(ctx.body) !== null,
				handler: createAuthMiddleware(async (ctx) => {
					const session = ctx.context.session ?? (await getSessionFromCtx(ctx));
					if (!session) throw APIError.from('UNAUTHORIZED', TWO_FACTOR_ERROR_CODES.INVALID_TWO_FACTOR_COOKIE);
					const totpCodeClaim = `totp-code:${session.user.id}:${submittedTotpCode(ctx.body)}`;
					const claimed = await ctx.context.internalAdapter.reserveVerificationValue({
						identifier: totpCodeClaim,
						value: session.user.id,
						expiresAt: new Date(Date.now() + SPENT_TOTP_CODE_TTL_MS),
					});
					if (!claimed) throw APIError.from('UNAUTHORIZED', TWO_FACTOR_ERROR_CODES.INVALID_CODE);
					return { context: { totpCodeClaim } };
				}),
			},
		],
		after: [
			{
				matcher: (ctx) => ctx.path === VERIFY_TOTP_PATH && isInvalidCode(ctx.context.returned),
				handler: createAuthMiddleware(async (ctx) => {
					const { totpCodeClaim } = ctx as ClaimContext;
					if (totpCodeClaim) await ctx.context.internalAdapter.deleteVerificationByIdentifier(totpCodeClaim);
				}),
			},
		],
	},
} satisfies BetterAuthPlugin;
