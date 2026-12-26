import { BROWSER_CLIENT, CRAWLER_CLIENT, type CrawlClient } from './crawl-regression.ts';

export type ModeledDayName = 'idle' | 'quiet' | 'ordinary' | 'crawler-wave' | 'deploy-day';

export type CostTarget = 'ambition' | 'acceptance';

export interface RequestClass {
	name: string;
	address: string;
	client: CrawlClient;
	expect: 'file' | 'function';
	why: string;
	perDay: Readonly<Partial<Record<ModeledDayName, number>>>;
}

export interface ModeledDay {
	name: ModeledDayName;
	description: string;
	deploys: number;
	maxFunctionRuns: number;
	meets: CostTarget | null;
	missReason?: string;
}

export interface ReleaseCadence {
	name: string;
	perWeek: number;
	why: string;
}

export const MAX_FUNCTION_BUNDLE_BYTES = 228_000_000;

export const RELEASE_CADENCES: readonly ReleaseCadence[] = [
	{ name: 'current', perWeek: 11.2, why: 'about 1.6 `vr dp` a day in December (#318)' },
	{
		name: 'two windows',
		perWeek: 2,
		why: 'Monday and Thursday after 08:00 UTC, urgent fixes exempt (#327, an owner policy, not activated here)',
	},
	{ name: 'one window', perWeek: 1, why: 'one routine release a week' },
];

const COND = 'agentic-architecture%2Fcomposes%2Fag-ui-endpoint%3Asatisfied';

export const MODELED_DAYS: readonly ModeledDay[] = [
	{
		name: 'idle',
		description: 'no visitors: crawlers on files, scanner probes, the MCP keep-alive and the three cron jobs',
		deploys: 0,
		maxFunctionRuns: 783,
		meets: 'acceptance',
	},
	{
		name: 'quiet',
		description: 'about 300 human visitors on top of the idle traffic',
		deploys: 0,
		maxFunctionRuns: 1_808,
		meets: 'acceptance',
	},
	{
		name: 'ordinary',
		description: 'about 1,000 human visitors, the classes that still run a function included',
		deploys: 0,
		maxFunctionRuns: 4_543,
		meets: 'acceptance',
	},
	{
		name: 'crawler-wave',
		description: 'an ordinary day plus a crawler wave of 500,000 requests on Ontology and Atlas addresses',
		deploys: 0,
		maxFunctionRuns: 6_543,
		meets: null,
		missReason:
			'storage of 48 retained deployments (#310 C1, owner decision) plus the scanner probes of the wave, which still render a 404 (#310 C5)',
	},
	{
		name: 'deploy-day',
		description: 'an ordinary day with one `vr dp`',
		deploys: 1,
		maxFunctionRuns: 4_543,
		meets: null,
		missReason: 'build minutes and one more retained deployment (#310 C8) on top of 48 retained (#310 C1)',
	},
];

const ordinary = (quiet: number, ordinaryDay: number, idle = 0) => ({
	idle,
	quiet,
	ordinary: ordinaryDay,
	'crawler-wave': ordinaryDay,
	'deploy-day': ordinaryDay,
});

export const REQUEST_CLASSES: readonly RequestClass[] = [
	{
		name: 'home page',
		address: '/',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'prerendered',
		perDay: ordinary(900, 3_000),
	},
	{
		name: 'localized page',
		address: '/de/cost-efficiency',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'prerendered per locale',
		perDay: ordinary(300, 1_000),
	},
	{
		name: 'page asset',
		address: '/favicon.svg',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'static asset',
		perDay: ordinary(3_000, 10_000),
	},
	{
		name: 'Atlas reader state',
		address: '/ontology?perspective=wheel&id=rate-limiting',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'reader state is a file (#278)',
		perDay: ordinary(150, 500),
	},
	{
		name: 'Explorer reading',
		address: '/ontology/agentic-architecture?view=wheel',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'readings are files',
		perDay: ordinary(150, 500),
	},
	{
		name: 'crawler on records',
		address: '/de/ontology/rate-limiting?view=plate',
		client: CRAWLER_CLIENT,
		expect: 'file',
		why: 'records and readings are files for crawlers too',
		perDay: { idle: 20_000, quiet: 20_000, ordinary: 20_000, 'crawler-wave': 220_000, 'deploy-day': 20_000 },
	},
	{
		name: 'crawler on Atlas reader state',
		address: '/ru/ontology?id=toasts&from=strata',
		client: CRAWLER_CLIENT,
		expect: 'file',
		why: 'reader state is a file (#278)',
		perDay: { idle: 5_000, quiet: 5_000, ordinary: 5_000, 'crawler-wave': 105_000, 'deploy-day': 5_000 },
	},
	{
		name: 'crawler on legacy condition links',
		address: `/ontology/agentic-architecture?from=strata&view=adoption&cond=${COND}`,
		client: CRAWLER_CLIENT,
		expect: 'file',
		why: 'a `cond` address is the record file (#311)',
		perDay: { idle: 5_000, quiet: 5_000, ordinary: 5_000, 'crawler-wave': 155_000, 'deploy-day': 5_000 },
	},
	{
		name: 'robots and sitemap',
		address: '/sitemap.xml',
		client: CRAWLER_CLIENT,
		expect: 'file',
		why: 'static',
		perDay: { idle: 250, quiet: 250, ordinary: 250, 'crawler-wave': 1_000, 'deploy-day': 250 },
	},
	{
		name: 'web app manifest',
		address: '/manifest.webmanifest',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'a prerendered file per language, linked by each page (#317)',
		perDay: ordinary(800, 3_000),
	},
	{
		name: 'legal page',
		address: '/impressum',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'a file; the routing table sends its X-Robots-Tag (#317)',
		perDay: ordinary(15, 50),
	},
	{
		name: 'scanner probe',
		address: '/.aws/config',
		client: CRAWLER_CLIENT,
		expect: 'function',
		why: 'unknown addresses render a 404 and are counted as crawler hits (#310 C5, kept rendered in #317)',
		perDay: { idle: 300, quiet: 600, ordinary: 1_500, 'crawler-wave': 3_500, 'deploy-day': 1_500 },
	},
	{
		name: 'unknown docs page',
		address: '/docs/no-such-page',
		client: CRAWLER_CLIENT,
		expect: 'function',
		why: 'its 404 names the address in canonical and alternate links (#310 C5, kept rendered in #317)',
		perDay: ordinary(100, 300),
	},
	{
		name: 'browser on a docs Markdown address',
		address: '/docs/foundation/cost-efficient-design.md',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'the routing table sends a document request to the page (#331); browser-shaped crawlers follow the alternate link',
		perDay: { idle: 40, quiet: 40, ordinary: 100, 'crawler-wave': 100, 'deploy-day': 100 },
	},
	{
		name: 'old privacy address',
		address: '/datenschutz',
		client: BROWSER_CLIENT,
		expect: 'file',
		why: 'the routing table answers the 308 (#317)',
		perDay: ordinary(5, 20),
	},
	{
		name: 'Atlas search',
		address: '/ontology?q=rate',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'a search is computed',
		perDay: ordinary(30, 150),
	},
	{
		name: 'settled condition',
		address: `/ontology/agentic-architecture?view=adoption&settle=${COND}`,
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'the planner settles a submitted condition (#311)',
		perDay: ordinary(15, 60),
	},
	{
		name: 'consent choice',
		address: '/api/consent',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'stores a visitor decision',
		perDay: ordinary(300, 1_000),
	},
	{
		name: 'journey beacon',
		address: '/api/analytics/journey/landing',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'only after consent',
		perDay: ordinary(250, 900),
	},
	{
		name: 'blog',
		address: '/blog',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'reads live posts',
		perDay: ordinary(30, 150),
	},
	{
		name: 'MCP keep-alive',
		address: '/api/mcp/public',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'one client pings every 180 s (#309, owner decision S2)',
		perDay: { idle: 480, quiet: 480, ordinary: 480, 'crawler-wave': 480, 'deploy-day': 480 },
	},
	{
		name: 'cron job',
		address: '/api/cron/due',
		client: BROWSER_CLIENT,
		expect: 'function',
		why: 'three scheduled runs a day (due sweep, bot ranges, crawler census)',
		perDay: { idle: 3, quiet: 3, ordinary: 3, 'crawler-wave': 3, 'deploy-day': 3 },
	},
];
