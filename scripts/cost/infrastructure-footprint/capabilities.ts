import { type Payload, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { BROWSER_CLIENT, type CrawlClient, type SiteAnswer, type SiteRequest } from '../crawl-regression.ts';
import { type ConfigurationName, CRON_SECRET } from './configurations.ts';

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

export interface FootprintCapability {
	name: string;
	/** The first configuration, by standing parts, that serves it. */
	smallest: ConfigurationName;
	use(visitor: Visitor): Promise<CapabilityOutcome>;
}

/** Object storage has no local stand-in here, in any configuration. */
const NEEDS_OBJECT_STORAGE = ['blog-orphan-reaper'];
const KEPT_WIDTH = 317;

const SERVED: CapabilityOutcome = { outcome: 'served' };
const refused = (loss: string): CapabilityOutcome => ({ outcome: 'refused', loss });
const degraded = (loss: string): CapabilityOutcome => ({ outcome: 'degraded', loss });

const SCRIPT: CrawlClient = {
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
const FORM: CrawlClient = {
	name: 'form',
	headers: {
		...BROWSER_CLIENT.headers,
		'content-type': 'application/x-www-form-urlencoded',
		origin: 'http://localhost',
	},
};
const MCP_HOST: CrawlClient = {
	name: 'MCP host',
	headers: {
		'user-agent': 'mcp-host/1.0',
		accept: 'application/json, text/event-stream',
		'content-type': 'application/json',
	},
};
const withHeaders = (client: CrawlClient, headers: Record<string, string>): CrawlClient => ({
	name: client.name,
	headers: { ...client.headers, ...headers },
});
const json = (body: unknown): SiteRequest => ({ method: 'POST', body: JSON.stringify(body) });
const fields = (values: Record<string, string>): SiteRequest => ({
	method: 'POST',
	body: new URLSearchParams(values).toString(),
});

const whole = (answer: SiteAnswer, mark: string | RegExp): CapabilityOutcome =>
	answer.status === 200 && answer.body.search(mark) !== -1 ? SERVED : refused(`status ${answer.status}`);

async function solvedCaptcha(visitor: Visitor): Promise<string | null> {
	const answer = await visitor.ask('/api/captcha/challenge', SCRIPT);
	if (answer.status !== 200) return null;
	const challenge = JSON.parse(answer.body) as Payload['challenge'];
	const solution = await solveChallenge({ challenge, deriveKey });
	return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64');
}

export const CAPABILITIES: readonly FootprintCapability[] = [
	{
		name: 'Read a page, in three languages',
		smallest: 'static-only',
		async use(visitor) {
			for (const address of ['/ced', '/de/ced', '/ru/ced', '/docs/foundation/principles']) {
				const answer = await visitor.ask(address);
				if (answer.answeredBy !== 'file') return refused(`${address} is not a file`);
			}
			return SERVED;
		},
	},
	{
		name: 'Look up a pattern in the quick search',
		smallest: 'static-only',
		use: async (visitor) => whole(await visitor.ask('/api/search-index/en'), 'rate-limiting'),
	},
	{
		name: 'Search the Atlas',
		smallest: 'minimal-dynamic',
		use: async (visitor) => whole(await visitor.ask('/ontology?q=rate'), 'rate-limiting'),
	},
	{
		name: 'Validate a form on the server',
		smallest: 'minimal-dynamic',
		async use(visitor) {
			const answer = await visitor.ask('/showcases/forms/basics/contact', FORM, fields({ name: '', email: 'x' }));
			return answer.status === 400 && /aria-invalid="true"/.test(answer.body)
				? SERVED
				: refused(`status ${answer.status}`);
		},
	},
	{
		name: 'Answer an agent: public Pattern MCP search',
		smallest: 'minimal-dynamic',
		use: async (visitor) =>
			whole(
				await visitor.ask(
					'/api/mcp/public',
					MCP_HOST,
					json({
						jsonrpc: '2.0',
						id: 1,
						method: 'tools/call',
						params: { name: 'search_patterns', arguments: { query: 'rate limiting' } },
					}),
				),
				'rate-limiting',
			),
	},
	{
		name: 'Search documents and blog posts together',
		smallest: 'without-redis',
		async use(visitor) {
			const [documents, posts] = [await visitor.ask('/search?q=caching'), await visitor.ask('/search?q=stance')];
			const found = whole(documents, /href="\/docs\//);
			if (found.outcome !== 'served') return found;
			return /href="\/blog\//.test(posts.body) ? SERVED : degraded('documents only, no blog posts');
		},
	},
	{
		name: 'Read the blog',
		smallest: 'without-redis',
		use: async (visitor) => whole(await visitor.ask('/blog'), 'i18n-stance-c-demo'),
	},
	{
		name: 'Send feedback',
		smallest: 'without-redis',
		async use(visitor) {
			const answer = await visitor.ask(
				'/feedback',
				FORM,
				fields({
					category: 'general',
					subject: 'Footprint',
					body: 'Written by the infrastructure footprint check.',
					nonce: crypto.randomUUID(),
					renderedAt: String(Date.now() - 60_000),
					bookmark: '',
				}),
			);
			return answer.status === 303 ? SERVED : refused(`status ${answer.status}`);
		},
	},
	{
		name: 'Sign in with an e-mailed code',
		smallest: 'without-redis',
		async use(visitor) {
			const email = 'reader@example.test';
			const token = await solvedCaptcha(visitor);
			if (!token) return refused('no captcha challenge');
			const sent = await visitor.ask(
				'/api/auth/email-otp/send-verification-otp',
				withHeaders(SCRIPT, { 'x-altcha-token': token }),
				json({ email, type: 'sign-in' }),
			);
			const otp = />(\d{6})</.exec(visitor.lastMail() ?? '')?.[1];
			if (sent.status !== 200 || !otp) return refused(`status ${sent.status}, no code sent`);
			const entered = await visitor.ask('/api/auth/sign-in/email-otp', SCRIPT, json({ email, otp }));
			visitor.session = /(?:__Secure-)?better-auth\.session_token=[^;]+/.exec(entered.headers['set-cookie'] ?? '')?.[0];
			return visitor.session ? SERVED : refused(`status ${entered.status}, no session`);
		},
	},
	{
		name: 'Keep a preference on the account',
		smallest: 'without-redis',
		async use(visitor) {
			const signedIn = withHeaders(SCRIPT, { cookie: visitor.session ?? '' });
			const saved = await visitor.ask('/api/preferences', signedIn, json({ sidebarWidth: KEPT_WIDTH }));
			if (saved.status !== 204) return refused(`status ${saved.status}`);
			const welcome = await visitor.ask('/account/settings', signedIn);
			if (welcome.status !== 303) return refused(`first visit answered ${welcome.status}, not the welcome redirect`);
			const settings = await visitor.ask('/account/settings', signedIn);
			return new RegExp(`sidebarWidth:${KEPT_WIDTH}\\b`).test(settings.body) ? SERVED : refused('nothing was kept');
		},
	},
	{
		name: 'Run the daily jobs',
		smallest: 'without-redis',
		async use(visitor) {
			const answer = await visitor.ask(
				'/api/cron/due',
				withHeaders(MCP_HOST, { authorization: `Bearer ${CRON_SECRET}` }),
			);
			if (answer.status !== 200) return refused(`status ${answer.status}`);
			const { data } = JSON.parse(answer.body) as {
				data: { ran: number; results: { slug: string; status: string }[] };
			};
			const failed = data.results.filter(({ status }) => status === 'failure').map(({ slug }) => slug);
			if (failed.length === 0) return SERVED;
			const loss = `${failed.length} of ${data.ran} failed: ${failed.join(', ')}`;
			return failed.every((slug) => NEEDS_OBJECT_STORAGE.includes(slug)) ? { outcome: 'served', loss } : degraded(loss);
		},
	},
	{
		name: 'Live relational showcase',
		smallest: 'without-redis',
		use: async (visitor) => whole(await visitor.ask('/showcases/db/relational/connection'), 'PostgreSQL 1'),
	},
	{
		name: 'Live cache showcase',
		smallest: 'full-service',
		async use(visitor) {
			const answer = await visitor.ask('/showcases/db/cache/connection');
			return /connected:(?:!0|true)/.test(answer.body) ? SERVED : refused('the page says it is not connected');
		},
	},
];
