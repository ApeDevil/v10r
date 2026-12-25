import { createHash } from 'node:crypto';
import { type Payload, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { BROWSER_CLIENT, type CrawlClient, type SiteAnswer, type SiteRequest } from '../crawl-regression.ts';

export type Outcome = 'served' | 'degraded' | 'refused' | 'unsupported';

export interface CapabilityOutcome {
	outcome: Outcome;
	/** What the visitor got, when it is not the whole thing. */
	loss?: string;
}

export interface Visitor {
	ask(address: string, client?: CrawlClient, request?: SiteRequest): Promise<SiteAnswer>;
	/** The body of the last mail the local mail provider accepted. */
	lastMail(): string | undefined;
	/** The `Cookie` header of the session this run signed in, once it has one. */
	session?: string;
}

export const SERVED: CapabilityOutcome = { outcome: 'served' };
export const refused = (loss: string): CapabilityOutcome => ({ outcome: 'refused', loss });
export const degraded = (loss: string): CapabilityOutcome => ({ outcome: 'degraded', loss });

export const SCRIPT: CrawlClient = {
	name: 'page script',
	headers: {
		'user-agent': BROWSER_CLIENT.headers['user-agent'],
		accept: 'application/json',
		'content-type': 'application/json',
		'sec-fetch-mode': 'cors',
		'sec-fetch-dest': 'empty',
		'x-requested-with': 'fetch',
		origin: 'http://localhost',
	},
};
export const FORM: CrawlClient = {
	name: 'form',
	headers: {
		...BROWSER_CLIENT.headers,
		'content-type': 'application/x-www-form-urlencoded',
		origin: 'http://localhost',
	},
};
export const MCP_HOST: CrawlClient = {
	name: 'MCP host',
	headers: {
		'user-agent': 'mcp-host/1.0',
		accept: 'application/json, text/event-stream',
		'content-type': 'application/json',
	},
};
export const withHeaders = (client: CrawlClient, headers: Record<string, string>): CrawlClient => ({
	name: client.name,
	headers: { ...client.headers, ...headers },
});
export const json = (body: unknown): SiteRequest => ({ method: 'POST', body: JSON.stringify(body) });
export const fields = (values: Record<string, string>): SiteRequest => ({
	method: 'POST',
	body: new URLSearchParams(values).toString(),
});

export const whole = (answer: SiteAnswer, mark: string | RegExp): CapabilityOutcome =>
	answer.status === 200 && answer.body.search(mark) !== -1 ? SERVED : refused(`status ${answer.status}`);

async function solvedCaptcha(visitor: Visitor, client: CrawlClient): Promise<string | null> {
	const answer = await visitor.ask('/api/captcha/challenge', client);
	if (answer.status !== 200) return null;
	const challenge = JSON.parse(answer.body) as Payload['challenge'];
	const solution = await solveChallenge({ challenge, deriveKey });
	return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
}

/** Everybody signs in from their own network address, because limits count by address. */
const addressOf = (email: string) => `198.18.${createHash('sha256').update(email).digest().subarray(0, 2).join('.')}`;

/** Sign `email` in with a mailed code. The session's `Cookie` header, or what was missing. */
export async function signInByMail(visitor: Visitor, email: string): Promise<{ session?: string; missing?: string }> {
	const client = withHeaders(SCRIPT, { 'x-forwarded-for': addressOf(email) });
	const token = await solvedCaptcha(visitor, client);
	if (!token) return { missing: 'no captcha challenge' };
	const mailsBefore = visitor.lastMail();
	const sent = await visitor.ask(
		'/api/auth/email-otp/send-verification-otp',
		withHeaders(client, { 'x-altcha-token': token }),
		json({ email, type: 'sign-in' }),
	);
	const mail = visitor.lastMail();
	const otp = mail === mailsBefore ? undefined : />(\d{6})</.exec(mail ?? '')?.[1];
	if (sent.status !== 200 || !otp) return { missing: `status ${sent.status}, no code sent` };
	const entered = await visitor.ask('/api/auth/sign-in/email-otp', client, json({ email, otp }));
	const session = /(?:__Secure-)?better-auth\.session_token=[^;]+/.exec(entered.headers['set-cookie'] ?? '')?.[0];
	return session ? { session } : { missing: `status ${entered.status}, no session` };
}
