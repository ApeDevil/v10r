import { type ConfigurationName, CRON_SECRET } from './configurations.ts';
import {
	type CapabilityOutcome,
	degraded,
	FORM,
	fields,
	json,
	MCP_HOST,
	refused,
	SCRIPT,
	SERVED,
	signInByMail,
	type Visitor,
	whole,
	withHeaders,
} from './visitor-requests.ts';

export interface FootprintCapability {
	name: string;
	/** The first configuration, by standing parts, that serves it. */
	smallest: ConfigurationName;
	use(visitor: Visitor): Promise<CapabilityOutcome>;
}

/** Object storage has no local stand-in here, in any configuration. */
const NEEDS_OBJECT_STORAGE = ['blog-orphan-reaper'];
const KEPT_WIDTH = 317;

export const CAPABILITIES: readonly FootprintCapability[] = [
	{
		name: 'Read a page, in three languages',
		smallest: 'static-only',
		async use(visitor) {
			for (const address of [
				'/cost-efficiency',
				'/de/cost-efficiency',
				'/ru/cost-efficiency',
				'/docs/foundation/principles',
			]) {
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
			const { session, missing } = await signInByMail(visitor, 'reader@example.test');
			visitor.session = session;
			return session ? SERVED : refused(missing ?? 'no session');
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
