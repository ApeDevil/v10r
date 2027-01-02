import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { oauthProvider } from '@better-auth/oauth-provider';
import { passkey } from '@better-auth/passkey';
import { type BetterAuthPlugin, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getOAuthState, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { emailOTP, jwt, magicLink, twoFactor } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import { describeFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';
import {
	BETTER_AUTH_SECRET,
	BETTER_AUTH_URL,
	DISCORD_CLIENT_ID,
	DISCORD_CLIENT_SECRET,
	GITHUB_CLIENT_ID,
	GITHUB_CLIENT_SECRET,
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET,
	MCP_PATTERNS_SURFACE,
	NODE_ENV,
	OAUTH_ISSUANCE_CONTROLS,
	TELEGRAM_CLIENT_ID,
	TELEGRAM_CLIENT_SECRET,
	VERCEL_ENV,
} from '$app/env/private';
import type { SignInProviderId } from '../../sign-in-providers';
// Use relative import — the Better Auth CLI resolves no import alias, `#lib` included (Issue #2252)
import { db } from '../db';
import { user as userTable } from '../db/schema/auth/_better-auth';
import { touchPasskeyLastUsed } from '../db/user/mutations';
import { isPlaceholderAddress } from '../db/user/placeholder-address';
import { findAccountRecoveryCode, spendAccountRecoveryCode } from './account-recovery-codes';
import { accountRecoverySessions } from './account-recovery-session';
import { authorizationAlreadyCovers } from './application-authorizations';
import {
	EMAIL_OTP_EXPIRES_IN,
	EMAIL_OTP_MAX_ATTEMPTS,
	MAGIC_LINK_EXPIRES_IN,
	SESSION_COOKIE_MAX_AGE,
	SESSION_EXPIRES_IN,
	SESSION_UPDATE_AGE,
	TWO_FACTOR_ISSUER,
} from './config';
import { findRedeemableDeviceSignIn, redeemDeviceSignIn } from './device-sign-in';
import { deviceSignInSessions } from './device-sign-in-session';
import { discordPersonOf } from './discord-sign-in';
import { type FactorChangeAction, onFactorChanged } from './factor-changes';
import {
	type OAuthIssuanceLease,
	type OAuthIssuanceRefusal,
	oauthIssuanceOf,
	siteOAuthIssuanceControls,
} from './oauth-issuance-controls';
import {
	ACCESS_TOKEN_SIGNING_KEY,
	issuedMcpServices,
	MCP_ACCESS_TOKEN_TTL,
	MCP_REFRESH_TOKEN_TTL,
	OFFLINE_ACCESS_SCOPE,
	oauthScopes,
	patternReadSurfaceEnabled,
	RETIRING_ACCESS_TOKEN_SIGNING_KEY,
	resourceIdentifier,
} from './protected-mcp-services';
import { magicLinkTemplate, otpTemplate, sendAuthEmail } from './send-auth-email';
import { singleUseTotp } from './single-use-totp';
import { resolveSiteUrl } from './site-url';
import { recordAccountRecovery, recordAuthentication } from './step-up';
import { telegramSignIn } from './telegram-sign-in';
import { wayInChangeStanding } from './ways-in';

function requireEnv(name: string, value: string | undefined): string {
	if (!value) throw new Error(`Missing required environment variable: ${name}`);
	return value;
}

if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) {
	throw new Error('BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32');
}

/** The canonical site URL (`site-url.ts`): `BETTER_AUTH_URL`, or the Vite dev server in dev. */
export const siteUrl = resolveSiteUrl(BETTER_AUTH_URL, dev);
const baseURL = siteUrl.origin;

const issuedServices = issuedMcpServices(patternReadSurfaceEnabled(MCP_PATTERNS_SURFACE));
const issuedScopes = oauthScopes(issuedServices);

const githubClientId = requireEnv('GITHUB_CLIENT_ID', GITHUB_CLIENT_ID);
const githubClientSecret = requireEnv('GITHUB_CLIENT_SECRET', GITHUB_CLIENT_SECRET);
const googleClientId = requireEnv('GOOGLE_CLIENT_ID', GOOGLE_CLIENT_ID);
const googleClientSecret = requireEnv('GOOGLE_CLIENT_SECRET', GOOGLE_CLIENT_SECRET);

const discordCredentials =
	DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET
		? { clientId: DISCORD_CLIENT_ID, clientSecret: DISCORD_CLIENT_SECRET }
		: null;
const telegramCredentials =
	TELEGRAM_CLIENT_ID && TELEGRAM_CLIENT_SECRET
		? { clientId: TELEGRAM_CLIENT_ID, clientSecret: TELEGRAM_CLIENT_SECRET }
		: null;

export const offeredSignInProviders: readonly SignInProviderId[] = [
	'google',
	'github',
	...(discordCredentials ? (['discord'] as const) : []),
	...(telegramCredentials ? (['telegram'] as const) : []),
];

/**
 * Passkeys are disabled on Vercel preview deployments at the plugin level
 * (endpoints 404, not just hidden UI): *.vercel.app is on the Public Suffix
 * List, so a preview URL can never satisfy the production rpID and a
 * half-working ceremony surface would only invite confusion.
 */
export const passkeysEnabled = VERCEL_ENV !== 'preview';

/**
 * Step-up enforcement + factor-change side effects.
 *
 * These global hooks are the single un-skippable chokepoint for the passkey,
 * TOTP and linking endpoints — authClient calls hit the plugin endpoints directly, so form
 * actions can't carry the audit/notify/revoke duties.
 *
 * twoFactor's challenge flow never triggers for this app's passwordless
 * sign-in methods (by upstream design); TOTP here is exclusively a step-up
 * factor for sensitive actions, stamped on successful verification.
 */
/** Endpoints that add a way into the account, or change or reveal the factor that vouches for adding one. */
const STEP_UP_REQUIRED_PATHS = new Set([
	'/two-factor/enable',
	'/two-factor/get-totp-uri',
	'/two-factor/disable',
	'/two-factor/generate-backup-codes',
	'/passkey/generate-register-options',
	'/passkey/verify-registration',
	'/link-social',
]);

/** Library endpoints that would remove the last way in; `ways-in.ts` removes under the account's lock instead. */
const UNGUARDED_REMOVAL_PATHS = ['/unlink-account', '/passkey/delete-passkey'];

const issuanceControls = siteOAuthIssuanceControls(OAUTH_ISSUANCE_CONTROLS, BETTER_AUTH_SECRET);

const ISSUANCE_REFUSALS = {
	exhausted: { status: 'TOO_MANY_REQUESTS', code: 'OAUTH_ISSUANCE_CAPPED' },
	throttled: { status: 'TOO_MANY_REQUESTS', code: 'OAUTH_ISSUANCE_BUSY' },
	busy: { status: 'TOO_MANY_REQUESTS', code: 'OAUTH_ISSUANCE_BUSY' },
	unavailable: { status: 'SERVICE_UNAVAILABLE', code: 'OAUTH_ISSUANCE_UNAVAILABLE' },
} as const;

function issuanceRefused(refusal: OAuthIssuanceRefusal): APIError {
	const { status, code } = ISSUANCE_REFUSALS[refusal.reason];
	const what = refusal.issuance === 'registration' ? 'New application registrations' : 'New application authorizations';
	return new APIError(
		status,
		{
			error: 'temporarily_unavailable',
			code,
			error_description:
				refusal.reason === 'exhausted' ? `${what} are paused for today.` : `${what} are paused; try again shortly.`,
		},
		{ 'Retry-After': String(refusal.retryAfterSeconds) },
	);
}

async function repeatsGivenAuthorization(ctx: Parameters<typeof getSessionFromCtx>[0]): Promise<boolean> {
	const session = ctx.context.session ?? (await getSessionFromCtx(ctx));
	const body = ctx.body as { oauth_query?: unknown; scope?: unknown } | undefined;
	if (!session || typeof body?.oauth_query !== 'string') return false;
	const signed = new URLSearchParams(body.oauth_query);
	const clientId = signed.get('client_id');
	const scope = typeof body.scope === 'string' ? body.scope : signed.get('scope');
	if (!clientId || !scope) return false;
	return authorizationAlreadyCovers({
		userId: session.user.id,
		clientId,
		scopes: scope.split(' ').filter(Boolean),
		resource: signed.get('resource'),
	});
}

function issuanceSucceeded(returned: unknown): boolean {
	if (isAPIError(returned)) return false;
	return !(returned instanceof Response) || returned.ok;
}

const oauthIssuanceControlsPlugin = {
	id: 'oauth-issuance-controls',
	hooks: {
		before: [
			{
				matcher: (ctx) => issuanceControls.enabled && oauthIssuanceOf(ctx.path ?? '', ctx.body) !== null,
				handler: createAuthMiddleware(async (ctx) => {
					const issuance = await issuanceControls.admit(
						ctx.path,
						ctx.body,
						ctx.headers?.get('x-client-ip') ?? null,
						() => repeatsGivenAuthorization(ctx),
					);
					if (issuance && !issuance.admitted) throw issuanceRefused(issuance.refusal);
					if (issuance) return { context: { oauthIssuanceLease: issuance.lease } };
				}),
			},
		],
		after: [
			{
				matcher: (ctx) => issuanceControls.enabled && oauthIssuanceOf(ctx.path ?? '', ctx.body) !== null,
				handler: createAuthMiddleware(async (ctx) => {
					const lease = (ctx as { oauthIssuanceLease?: OAuthIssuanceLease }).oauthIssuanceLease;
					if (lease) await issuanceControls.settle(lease, issuanceSucceeded(ctx.context.returned));
				}),
			},
		],
	},
} satisfies BetterAuthPlugin;

function namesPlaceholderAddress(body: unknown): boolean {
	const email = (body as { email?: unknown } | undefined)?.email;
	return typeof email === 'string' && isPlaceholderAddress(email);
}

const beforeHook = createAuthMiddleware(async (ctx) => {
	if (namesPlaceholderAddress(ctx.body)) {
		throw new APIError('BAD_REQUEST', { message: 'invalid_email', code: 'INVALID_EMAIL' });
	}
	if (!STEP_UP_REQUIRED_PATHS.has(ctx.path)) return;
	const session = ctx.context.session ?? (await getSessionFromCtx(ctx));
	if (!session) return;

	const standing = await wayInChangeStanding(session.user.id, session.session.id);
	if (standing === 'needs-second-factor') {
		throw new APIError('FORBIDDEN', { message: 'step_up_required', code: 'STEP_UP_REQUIRED' });
	}
	if (standing === 'needs-fresh-sign-in') {
		throw new APIError('FORBIDDEN', { message: 'fresh_sign_in_required', code: 'FRESH_SIGN_IN_REQUIRED' });
	}
});

/**
 * Better Auth labels a passkey and an authenticator entry with the account's address, which the
 * browser's picker and the authenticator app then show. Without a real address, the name stands in.
 */
function withNameForAddress(returned: unknown, user: { email: string; name: string }): object | null {
	if (typeof returned !== 'object' || returned === null) return null;
	const label = user.name || TWO_FACTOR_ISSUER;
	if ('totpURI' in returned && typeof returned.totpURI === 'string') {
		const totpURI = returned.totpURI.replace(encodeURIComponent(user.email), encodeURIComponent(label));
		return { ...returned, totpURI };
	}
	if ('challenge' in returned && 'user' in returned && typeof returned.user === 'object') {
		return { ...returned, user: { ...returned.user, name: label, displayName: label } };
	}
	return null;
}

const afterHook = createAuthMiddleware(async (ctx) => {
	if (ctx.context.returned instanceof APIError) return;

	const session = ctx.context.newSession ?? ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null));
	const user = session?.user;
	if (!user) return;
	const ip = ctx.headers?.get('x-client-ip') ?? null;

	const factorChange = (action: FactorChangeAction, revokeSiblings = false, detail?: Record<string, unknown>) =>
		onFactorChanged({
			userId: user.id,
			userEmail: user.email,
			action,
			detail,
			ip,
			revokeSiblings,
			currentSessionToken: session?.session?.token ?? null,
		});

	switch (ctx.path) {
		case '/passkey/verify-registration':
			await factorChange('passkey.added');
			break;
		case '/passkey/update-passkey':
			await factorChange('passkey.renamed');
			break;
		case '/passkey/verify-authentication': {
			// App-owned lastUsedAt; the plugin looks the credential up by the
			// assertion's id, so the same value keys our update. Fire-and-forget.
			const credentialID = (ctx.body as { response?: { id?: string } } | undefined)?.response?.id;
			if (credentialID) {
				touchPasskeyLastUsed(credentialID).catch((err) =>
					console.error('[auth] passkey lastUsedAt update failed:', describeFailure(err)),
				);
			}
			break;
		}
		case '/two-factor/enable':
			await factorChange('2fa.enabled');
			break;
		case '/two-factor/disable':
			await factorChange('2fa.disabled', true);
			break;
		case '/two-factor/generate-backup-codes':
			await factorChange('2fa.backup_codes_regenerated');
			break;
	}
	if (session?.session?.id) {
		await recordAuthentication(ctx.path, session.session.id, ctx.context.newSession?.session.id === session.session.id);
	}
	if (isPlaceholderAddress(user.email)) {
		const named = withNameForAddress(ctx.context.returned, user);
		if (named) return ctx.json(named);
	}
});

export const auth = betterAuth({
	database: drizzleAdapter(db, { provider: 'pg' }),
	secret: BETTER_AUTH_SECRET,
	baseURL,
	trustedOrigins: [baseURL],

	// Pin the IP source explicitly. hooks.server.ts stamps `x-client-ip` from
	// event.getClientAddress() (the platform-trusted source on Vercel) before
	// any handler runs. Without this pinning, Better Auth's default reads
	// x-forwarded-for first, which is mutable by clients on serverless origins
	// that don't sit behind a trusted proxy on every request path.
	advanced: {
		ipAddress: {
			ipAddressHeaders: ['x-client-ip'],
		},
		// Force the Secure cookie attribute explicitly rather than relying on
		// baseURL-scheme inference (which silently drops Secure on a misconfigured
		// http:// baseURL). Production is always https on Vercel.
		useSecureCookies: NODE_ENV === 'production',
	},

	emailAndPassword: { enabled: false },

	/**
	 * OAuth provider tokens are encrypted at rest.
	 *
	 * `auth.account` holds `access_token`, `refresh_token` and `id_token` as
	 * plain text columns, so a read-only database leak — a connection string, a Neon
	 * branch, a logical backup — would expose live GitHub and Google
	 * credentials alongside the account linkage, usable until they expire.
	 *
	 * This is Better Auth's own supported flag rather than a hand-rolled column
	 * transform, which matters: ad-hoc ciphertext the framework cannot read would
	 * break its refresh path the first time anything needed it, and would do so
	 * long after the change, in a code path nobody was looking at.
	 *
	 * v10r never consumes these tokens — the providers are used for identity
	 * only, and `getUserOAuthSummary` projects them to presence booleans at query
	 * level so they cannot leave the database layer.
	 *
	 * Rows written before this was enabled stay plaintext; nothing reads them, and
	 * they are overwritten on the account holder's next sign-in.
	 */
	account: {
		encryptOAuthTokens: true,
		accountLinking: {
			disableImplicitLinking: true,
			allowDifferentEmails: true,
			// Linking from inside the account needs no verified address there; implicit linking stays off.
			trustedProviders: ['discord', 'telegram'],
		},
	},

	disabledPaths: UNGUARDED_REMOVAL_PATHS,
	onAPIError: { errorURL: `${baseURL}/auth/recovery` },

	/**
	 * `banned` / `banReason` exist in Postgres but, without the admin plugin, are
	 * invisible to Better Auth unless declared here. `input: false` keeps them
	 * server-owned — a client must never be able to set its own ban state at sign-up.
	 */
	user: {
		additionalFields: {
			banned: { type: 'boolean', required: false, input: false },
			banReason: { type: 'string', required: false, input: false },
		},
	},

	databaseHooks: {
		account: {
			create: {
				after: async (linked, ctx) => {
					const link = ctx?.path === '/link-social' || (await getOAuthState().catch(() => null))?.link;
					if (!link) return;
					const [owner] = await db
						.select({ email: userTable.email })
						.from(userTable)
						.where(eq(userTable.id, linked.userId));
					if (!owner) return;
					await onFactorChanged({
						userId: linked.userId,
						userEmail: owner.email,
						action: 'provider.linked',
						detail: { provider: linked.providerId },
						ip: ctx?.headers?.get('x-client-ip') ?? null,
					});
				},
			},
		},
		session: {
			create: {
				/**
				 * Refusing at session CREATION is the other half of the ban.
				 * `sessionPopulate` rejects a banned user's existing sessions; this
				 * refuses a fresh one at sign-in, which no upstream code enforces
				 * without the admin plugin. One DB read per sign-in, which is rare.
				 */
				before: async (session) => {
					const [row] = await db
						.select({ banned: userTable.banned })
						.from(userTable)
						.where(eq(userTable.id, session.userId))
						.limit(1);
					if (row?.banned) {
						throw new APIError('FORBIDDEN', { message: 'account_banned', code: 'ACCOUNT_BANNED' });
					}
					return { data: session };
				},
			},
		},
	},

	/**
	 * Scopes are deliberately NOT declared.
	 *
	 * All providers fall back to their identity-only defaults — `user:email` for
	 * GitHub, `openid email profile` for Google, `identify email` for Discord — which is already the minimum
	 * this app needs, since it consumes no provider API. Re-stating them here
	 * would add a way to get sign-in wrong (OAuth is the only way in; there is no
	 * password path) without removing a single permission. If a provider API is
	 * ever called, that is the moment to pin the scope list explicitly.
	 */
	socialProviders: {
		github: {
			clientId: githubClientId,
			clientSecret: githubClientSecret,
		},
		google: {
			clientId: googleClientId,
			clientSecret: googleClientSecret,
		},
		...(discordCredentials ? { discord: { ...discordCredentials, mapProfileToUser: discordPersonOf } } : {}),
	},

	session: {
		expiresIn: SESSION_EXPIRES_IN,
		updateAge: SESSION_UPDATE_AGE,

		cookieCache: {
			enabled: true,
			maxAge: SESSION_COOKIE_MAX_AGE,
		},
	},

	hooks: {
		before: beforeHook,
		after: afterHook,
	},

	/**
	 * The Better Auth `admin()` plugin is deliberately NOT enabled.
	 *
	 * It authorizes on the `user.role` DB column, which would put a second
	 * privilege plane next to this app's `ADMIN_USER_ID` env list — and mounts
	 * ~16 endpoints under /api/auth/admin/* including `impersonate-user`, which
	 * mints a real session as another user. Because `svelteKitHandler` answers
	 * /api/auth/* without calling resolve(), that plane also sits outside the
	 * csrfProtection / sessionPopulate / devRouteGuard handlers entirely.
	 *
	 * The env-list design exists precisely so that database write access cannot
	 * confer admin. Enabling this plugin would hand that property back. Ban and
	 * unban are implemented directly against the schema instead — see
	 * routes/[[locale=locale]]/admin/users/+page.server.ts.
	 */
	plugins: [
		magicLink({
			sendMagicLink: async ({ email, url }: { email: string; url: string }) => {
				await sendAuthEmail({
					to: email,
					subject: 'Sign in to Velociraptor',
					html: magicLinkTemplate(url),
				});
			},
			expiresIn: MAGIC_LINK_EXPIRES_IN,
		}),
		emailOTP({
			sendVerificationOTP: async ({ email, otp, type }: { email: string; otp: string; type: string }) => {
				await sendAuthEmail({
					to: email,
					subject: type === 'sign-in' ? 'v10r log-in code' : 'Your verification code',
					html: otpTemplate(otp),
				});
			},
			otpLength: 6,
			expiresIn: EMAIL_OTP_EXPIRES_IN,
			allowedAttempts: EMAIL_OTP_MAX_ATTEMPTS,
			sendVerificationOnSignUp: true,
		}),
		// TOTP is a step-up factor only: passwordless sign-ins are never
		// challenged (upstream scopes the challenge to credential sign-in),
		// and allowPasswordless lets credential-less users manage enrollment.
		twoFactor({
			issuer: TWO_FACTOR_ISSUER,
			allowPasswordless: true,
			skipVerificationOnEnable: false,
		}),
		singleUseTotp,
		...(telegramCredentials ? [telegramSignIn(telegramCredentials)] : []),
		/**
		 * Velociraptor as an OAuth 2.1 authorization server for external applications (MCP
		 * hosts) acting on behalf of a signed-in user — docs/blueprint/architecture/mcp-authorization.md.
		 *
		 * `jwt()` signs the access tokens: every MCP client sends RFC 8707 `resource`, and a
		 * token with an audience is a JWT the service verifies in-process against these keys.
		 * Revocation does not wait for `exp`: the service also checks, per request, that the
		 * application authorization still exists and the account is not banned
		 * (`application-authorizations.ts`).
		 *
		 * Clients identify themselves by a Client ID Metadata Document (preferred, MCP
		 * 2025-11-25+) or by Dynamic Client Registration (kept because hosts still use it).
		 * Registration is unauthenticated by necessity — an MCP host has no account here — so
		 * it is bounded instead: public clients only in practice (PKCE S256 is required for
		 * every client), exact redirect-URI matching, only the issued scopes (`oauthScopes`), the
		 * plugin's per-IP register limit plus the app's machine-endpoint bucket (hooks), and a
		 * client name that the authorization page labels as self-declared. With
		 * `OAUTH_ISSUANCE_CONTROLS=on`, new registrations and new authorizations are also bounded
		 * site-wide (`oauth-issuance-controls.ts`); sign-in, refresh and revocation never are.
		 */
		jwt({
			jwks: {
				keyPairConfig: ACCESS_TOKEN_SIGNING_KEY,
				keyPairConfigs: [RETIRING_ACCESS_TOKEN_SIGNING_KEY],
			},
		}),
		oauthProvider({
			loginPage: '/auth/login',
			consentPage: '/auth/authorize',
			scopes: issuedScopes,
			resources: issuedServices.map((service) => ({
				identifier: resourceIdentifier(service, baseURL),
				name: service.name,
				// The resource's scope filter applies to every scope of the token, protocol scopes
				// included: without `offline_access` here the stored refresh token loses it and the
				// first refresh returns no rotated refresh token.
				allowedScopes: [service.scope, OFFLINE_ACCESS_SCOPE],
				accessTokenTtl: MCP_ACCESS_TOKEN_TTL,
				refreshTokenTtl: MCP_REFRESH_TOKEN_TTL,
			})),
			// Boot-time config is the source of truth for the resource policy: a changed TTL or
			// scope list applies on the next deploy instead of being shadowed by the first seed.
			resourceSeedMode: 'overwrite',
			grantTypes: ['authorization_code', 'refresh_token'],
			accessTokenExpiresIn: MCP_ACCESS_TOKEN_TTL,
			refreshTokenExpiresIn: MCP_REFRESH_TOKEN_TTL,
			allowDynamicClientRegistration: true,
			allowUnauthenticatedClientRegistration: true,
			// Local MCP clients (MCP Inspector, Claude Code over DCR) register an http loopback
			// redirect and usually omit `application_type`; the "web" default refuses loopback.
			// "infer" classifies exactly those as native (RFC 8252) and validates every URI
			// against the native rules; a sent `application_type` is never overridden.
			clientRegistrationDefaultApplicationType: 'infer',
			// Per-client resource linking stays on (RFC 8707 §3, upstream default): every newly
			// registered client — DCR or metadata document — is linked to the protected MCP
			// services, so removing a link is a per-client kill switch for one service. The
			// user's authorization, not the link, is what grants access.
			clientRegistrationDefaultResources: issuedServices.map((service) => resourceIdentifier(service, baseURL)),
			clientRegistrationDefaultScopes: issuedScopes,
			clientRegistrationAllowedScopes: issuedScopes,
			advertisedMetadata: { scopes_supported: issuedScopes },
			// The RFC 8414 document is served at the origin root by
			// routes/.well-known/oauth-authorization-server/api/auth (issuer has a path).
			silenceWarnings: { oauthAuthServerConfig: true, openidConfig: true },
			// Shared egress: every Claude user's token refresh comes from one Anthropic range,
			// so the plugin's 20/min token default would throttle all of them together. The
			// app-level machine bucket in hooks.server.ts is the real per-IP ceiling.
			rateLimit: {
				token: { window: 60, max: 600 },
				register: { window: 60, max: 30 },
				authorize: { window: 60, max: 60 },
				revoke: { window: 60, max: 120 },
				introspect: false,
				userinfo: false,
			},
		}),
		deviceSignInSessions({ find: findRedeemableDeviceSignIn, redeem: redeemDeviceSignIn }),
		accountRecoverySessions({
			find: findAccountRecoveryCode,
			spend: spendAccountRecoveryCode,
			secure: async ({ user, session, ip }) => {
				await onFactorChanged({
					userId: user.id,
					userEmail: user.email,
					action: 'recovery_code.used',
					ip,
					revokeSiblings: true,
					currentSessionToken: session.token,
				});
				await recordAccountRecovery(session.id);
			},
		}),
		cimd({
			fetchClientMetadataResource,
			metadataProfile: 'mcp-2026-07-28',
		}),
		...(passkeysEnabled
			? [
					passkey({
						rpID: siteUrl.hostname,
						rpName: 'Velociraptor',
						origin: siteUrl.origin,
					}),
				]
			: []),
		oauthIssuanceControlsPlugin,
	],
});
