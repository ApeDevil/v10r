export interface SyntheticPerson {
	id: string;
	name: string;
}

const TELEGRAM = 'https://oauth.telegram.org';
export const TELEGRAM_TEST_CLIENT_ID = '7000000001';

const base64url = (data: ArrayBuffer | string) => Buffer.from(data as string).toString('base64url');

/** Telegram's sign-in as its documentation describes it, with every answer open to tampering. */
export class SyntheticTelegram {
	person: SyntheticPerson = { id: '1', name: 'Maki' };
	/** Overrides claims of the next answers; an `undefined` value leaves the claim out. */
	claims: Record<string, unknown> = {};
	signedByStranger = false;
	header: Record<string, unknown> = { alg: 'RS256', kid: 'telegram-1' };
	readonly tokenRequests: { authorization: string | null; body: URLSearchParams }[] = [];

	private constructor(
		private readonly own: CryptoKeyPair,
		private readonly stranger: CryptoKeyPair,
	) {}

	static async open(): Promise<SyntheticTelegram> {
		const newKeys = () =>
			crypto.subtle.generateKey(
				{ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
				true,
				['sign', 'verify'],
			);
		return new SyntheticTelegram(await newKeys(), await newKeys());
	}

	private async idToken(): Promise<string> {
		const now = Math.floor(Date.now() / 1000);
		const claims = {
			iss: TELEGRAM,
			aud: TELEGRAM_TEST_CLIENT_ID,
			sub: this.person.id,
			id: Number(this.person.id),
			name: this.person.name,
			iat: now,
			exp: now + 3600,
			...this.claims,
		};
		const signed = `${base64url(JSON.stringify(this.header))}.${base64url(JSON.stringify(claims))}`;
		const { privateKey } = this.signedByStranger ? this.stranger : this.own;
		const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(signed));
		return `${signed}.${base64url(signature)}`;
	}

	async answer(url: URL, request: Request): Promise<Response | null> {
		if (url.origin !== TELEGRAM) return null;
		if (url.pathname === '/token') {
			this.tokenRequests.push({
				authorization: request.headers.get('authorization'),
				body: new URLSearchParams(await request.text()),
			});
			return Response.json({
				access_token: 'telegram-access-token',
				token_type: 'Bearer',
				expires_in: 3600,
				id_token: await this.idToken(),
			});
		}
		if (url.pathname === '/.well-known/jwks.json') {
			const key = await crypto.subtle.exportKey('jwk', this.own.publicKey);
			return Response.json({ keys: [{ ...key, kid: 'telegram-1', alg: 'RS256', use: 'sig' }] });
		}
		return null;
	}
}

export class SyntheticDiscord {
	person: SyntheticPerson = { id: '1', name: 'Maki' };
	/** What `/users/@me` says about the address; both fields may be missing there. */
	address: { email?: string | null; verified?: boolean } = {};

	answer(url: URL): Response | null {
		if (url.origin !== 'https://discord.com') return null;
		if (url.pathname === '/api/oauth2/token') {
			return Response.json({ access_token: 'discord-access-token', token_type: 'Bearer', scope: 'identify email' });
		}
		if (decodeURIComponent(url.pathname) === '/api/users/@me') {
			const { id, name } = this.person;
			return Response.json({ id, username: 'maki', global_name: name, avatar: 'a1b2c3', ...this.address });
		}
		return null;
	}
}
