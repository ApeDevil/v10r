import {
	createAuthorizationURL,
	type OAuthProvider,
	validateAuthorizationCode,
	validateToken,
} from '@better-auth/core/oauth2';
import type { BetterAuthPlugin } from 'better-auth';
import { newPlaceholderAddress } from '../db/user/placeholder-address';

const ISSUER = 'https://oauth.telegram.org';

/**
 * `telegram:bot_access` would let the bot write to the person. Messages have their own consent in
 * the notification settings, so signing in never asks for it, whatever the caller requests.
 */
const SCOPES = ['openid', 'profile'];

/** https://core.telegram.org/bots/telegram-login */
interface TelegramProfile {
	sub: string;
	name?: string;
	preferred_username?: string;
}

interface TelegramCredentials {
	clientId: string;
	clientSecret: string;
}

const text = (claim: unknown): string | undefined => (typeof claim === 'string' && claim ? claim : undefined);

/**
 * PKCE and the single-use state bind Telegram's answer to this browser's request. Telegram does
 * not document that it returns the nonce, so a missing one passes and a different one does not.
 */
async function readTelegramProfile(
	idToken: string,
	clientId: string,
	expectedNonce: string | undefined,
): Promise<TelegramProfile | null> {
	const { payload } = await validateToken(idToken, `${ISSUER}/.well-known/jwks.json`, {
		issuer: ISSUER,
		audience: clientId,
		algorithms: ['RS256', 'ES256', 'EdDSA'],
		requiredClaims: ['sub', 'iat', 'exp'],
	});
	if (payload.nonce !== undefined && payload.nonce !== expectedNonce) return null;
	const sub = text(payload.sub);
	return sub ? { sub, name: text(payload.name), preferred_username: text(payload.preferred_username) } : null;
}

function telegramProvider(credentials: TelegramCredentials): OAuthProvider<TelegramProfile> {
	return {
		id: 'telegram',
		name: 'Telegram',
		issuer: ISSUER,
		requiresIdTokenNonce: true,
		accountSubject: ({ profile }) => profile.sub,
		createAuthorizationURL: ({ state, codeVerifier, redirectURI, idTokenNonce }) =>
			createAuthorizationURL({
				id: 'telegram',
				options: credentials,
				authorizationEndpoint: `${ISSUER}/auth`,
				scopes: SCOPES,
				state,
				codeVerifier,
				redirectURI,
				nonce: idTokenNonce,
			}),
		// Only the unparsed answer goes on: the account row would otherwise keep both tokens.
		async validateAuthorizationCode({ code, codeVerifier, redirectURI }) {
			const { raw, scopes } = await validateAuthorizationCode({
				code,
				codeVerifier,
				redirectURI,
				options: credentials,
				tokenEndpoint: `${ISSUER}/token`,
				authentication: 'basic',
			});
			return { raw, scopes };
		},
		async getUserInfo({ raw, expectedIdTokenNonce }) {
			const idToken = text(raw?.id_token);
			if (!idToken) return null;
			const profile = await readTelegramProfile(idToken, credentials.clientId, expectedIdTokenNonce).catch(() => null);
			if (!profile) return null;
			return {
				user: {
					name: profile.name ?? profile.preferred_username,
					email: newPlaceholderAddress(),
					emailVerified: false,
				},
				data: profile,
			};
		},
	};
}

export function telegramSignIn(credentials: TelegramCredentials) {
	return {
		id: 'telegram-sign-in',
		init: (ctx) => ({
			context: { socialProviders: [...ctx.socialProviders, telegramProvider(credentials)] },
		}),
	} satisfies BetterAuthPlugin;
}
