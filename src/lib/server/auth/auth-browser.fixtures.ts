import { base32 } from '@better-auth/utils/base32';
import { createOTP } from '@better-auth/utils/otp';
import { expect } from 'vitest';
import {
	assertionResponse,
	registrationResponse,
	type SoftwareAuthenticator,
} from '#lib/server/test/software-authenticator.ts';

export const TOTP_STEP_MS = 30_000;

/** The code an authenticator shows `stepOffset` time steps away from now. */
export async function totpCode(secret: string, stepOffset = 0): Promise<string> {
	return createOTP(secret).hotp(Math.floor(Date.now() / TOTP_STEP_MS) + stepOffset);
}

/** One cookie jar talking to the sign-in service, as one browser of a synthetic person would. */
export class AuthBrowser {
	readonly jar = new Map<string, string>();

	constructor(
		private readonly handler: (request: Request) => Promise<Response>,
		private readonly origin: string,
		private readonly mailedCodes: readonly string[],
	) {}

	post(path: string, body: unknown = {}): Promise<Response> {
		return this.send(path, { method: 'POST', body: JSON.stringify(body) });
	}

	get(path: string): Promise<Response> {
		return this.send(path, { method: 'GET' });
	}

	headers(): Headers {
		const headers = new Headers({ 'content-type': 'application/json', origin: this.origin });
		if (this.jar.size > 0) headers.set('cookie', [...this.jar].map(([name, value]) => `${name}=${value}`).join('; '));
		return headers;
	}

	keepCookies(headers: Headers): void {
		for (const cookie of headers.getSetCookie()) {
			const [pair] = cookie.split(';');
			const separator = pair.indexOf('=');
			this.jar.set(pair.slice(0, separator), pair.slice(separator + 1));
		}
	}

	private async send(path: string, init: RequestInit): Promise<Response> {
		const response = await this.handler(
			new Request(`${this.origin}/api/auth${path}`, { ...init, headers: this.headers() }),
		);
		this.keepCookies(response.headers);
		return response;
	}

	async addPasskey(authenticator: SoftwareAuthenticator): Promise<Response> {
		const asked = await this.get('/passkey/generate-register-options');
		if (!asked.ok) return asked;
		const options = (await asked.json()) as { challenge: string; user: { id: string }; rp: { id: string } };
		const response = registrationResponse(authenticator, options, options.rp.id, this.origin);
		return this.post('/passkey/verify-registration', { response });
	}

	async signInWithPasskey(authenticator: SoftwareAuthenticator): Promise<Response> {
		const options = (await (await this.get('/passkey/generate-authenticate-options')).json()) as {
			challenge: string;
			rpId: string;
		};
		const response = assertionResponse(authenticator, options.challenge, options.rpId, this.origin);
		return this.post('/passkey/verify-authentication', { response });
	}

	async signIn(email: string): Promise<string> {
		await this.post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
		const response = await this.post('/sign-in/email-otp', { email, otp: this.mailedCodes.at(-1) });
		expect(response.status).toBe(200);
		return ((await response.json()) as { user: { id: string } }).user.id;
	}

	async startTotpEnrolment(): Promise<{ secret: string; backupCodes: string[] }> {
		const response = await this.post('/two-factor/enable', { method: 'totp' });
		const { totpURI, backupCodes } = (await response.json()) as { totpURI: string; backupCodes: string[] };
		const secret = new TextDecoder().decode(base32.decode(new URL(totpURI).searchParams.get('secret') ?? ''));
		return { secret, backupCodes };
	}

	async enrolTotp(): Promise<string> {
		const { secret } = await this.startTotpEnrolment();
		expect((await this.verifyTotp(await totpCode(secret))).status).toBe(200);
		return secret;
	}

	verifyTotp(code: string): Promise<Response> {
		return this.post('/two-factor/verify-totp', { code });
	}

	verifyBackupCode(code: string): Promise<Response> {
		return this.post('/two-factor/verify-backup-code', { code });
	}
}
