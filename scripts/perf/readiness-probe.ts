/**
 * Readiness probe: what a fixed set of hostile, careless and ordinary requests costs the built
 * deployment, read from the server that replays its routing table (`serve-build-output.ts`).
 *
 * Each case says which part of the deployment should answer (`file`, `function` or `route`) and
 * with which status; the probe sends it, reads `x-answered-by`, and after each group reads the
 * server's own count of function runs, bytes and CPU from `/__build-output/stats`. The budget
 * groups send 61 requests on purpose: the 61st is the first refusal. That is load, so the probe
 * refuses any origin but this machine. Production is checked by hand, with the few requests in
 * docs/stack/ops/production-acceptance.md, never with this.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/readiness-probe.ts --origin http://localhost:4180 [--json]
 *
 * Serve with the databases unset (`.env.placeholder`), `VERCEL=1` and `VERCEL_ENV=production`:
 * every dependency then fails, which is the case the dependency group is about, and the server
 * behaves as on the platform (no in-process job schedulers, the production `robots.txt`). With databases set the same cases measure the healthy
 * path. It exits 1 when a case answers otherwise than expected.
 */

type AnsweredBy = 'file' | 'function' | 'route';

interface ProbeCase {
	name: string;
	path: string;
	headers?: Record<string, string>;
	/** `cdnCached`: the response carries `s-maxage`, so the CDN answers repeats without a run. */
	expect: { answeredBy: AnsweredBy; status: number | number[]; cdnCached?: true };
}

interface ProbeGroup {
	name: string;
	cases: ProbeCase[];
	/**
	 * Send the only case `times` times: the first must answer as the case expects, the last must be
	 * refused as `refused` says. A limiter in front of the budget may refuse earlier; the counts of
	 * each status are reported.
	 */
	repeat?: { times: number; refused: ProbeCase['expect'] };
}

const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CRAWLER = 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)';
const navigation = { 'user-agent': BROWSER, accept: 'text/html', 'sec-fetch-mode': 'navigate' };
/** A session cookie of the shape Better Auth signs, whose signature cannot verify. */
const forgedSession = `better-auth.session_token=${'a'.repeat(32)}.${'b'.repeat(43)}%3D`;

const GROUPS: ProbeGroup[] = [
	{
		name: 'files',
		cases: [
			{ name: 'home', path: '/', headers: navigation, expect: { answeredBy: 'file', status: 200 } },
			{ name: 'atlas', path: '/ontology', headers: navigation, expect: { answeredBy: 'file', status: 200 } },
			{
				name: 'pattern page',
				path: '/ontology/agentic-architecture',
				headers: navigation,
				expect: { answeredBy: 'file', status: 200 },
			},
			{ name: 'German page', path: '/de/ontology', headers: navigation, expect: { answeredBy: 'file', status: 200 } },
			{ name: 'CED page', path: '/cost-efficiency', headers: navigation, expect: { answeredBy: 'file', status: 200 } },
			{ name: 'llms.txt', path: '/llms.txt', expect: { answeredBy: 'file', status: 200 } },
			{ name: 'robots.txt', path: '/robots.txt', expect: { answeredBy: 'file', status: 200 } },
			{ name: 'sitemap index', path: '/sitemap.xml', expect: { answeredBy: 'file', status: 200 } },
			{ name: 'pages sitemap', path: '/sitemap-pages.xml', expect: { answeredBy: 'file', status: 200 } },
			{
				name: 'blog sitemap (database unset)',
				path: '/sitemap-blog.xml',
				expect: { answeredBy: 'function', status: 200, cdnCached: true },
			},
			{
				name: 'crawler on a file',
				path: '/ontology',
				headers: { 'user-agent': CRAWLER },
				expect: { answeredBy: 'file', status: 200 },
			},
		],
	},
	{
		name: 'cookies',
		cases: [
			{
				name: 'session cookie, junk value',
				path: '/',
				headers: { ...navigation, cookie: 'better-auth.session_token=junk' },
				expect: { answeredBy: 'file', status: 200 },
			},
			{
				name: 'session cookie, 4 KB junk',
				path: '/ontology',
				headers: { ...navigation, cookie: `better-auth.session_token=${'x'.repeat(4096)}` },
				expect: { answeredBy: 'file', status: 200 },
			},
			{
				name: 'session cookie, right shape, forged',
				path: '/',
				headers: { ...navigation, cookie: forgedSession },
				expect: { answeredBy: 'function', status: 200 },
			},
			{
				name: 'secure session cookie, forged',
				path: '/ontology',
				headers: { ...navigation, cookie: `__Secure-${forgedSession}` },
				expect: { answeredBy: 'function', status: 200 },
			},
			{
				name: 'palette cookie without a custom palette',
				path: '/',
				headers: { ...navigation, cookie: 'v10r_style=dark' },
				expect: { answeredBy: 'file', status: 200 },
			},
		],
	},
	{
		name: 'canonical addresses',
		cases: [
			{
				name: 'base locale prefix',
				path: '/en/ontology',
				headers: navigation,
				expect: { answeredBy: 'function', status: 308 },
			},
			{
				name: 'open redirect through the prefix',
				path: '/en//evil.example',
				headers: navigation,
				expect: { answeredBy: 'function', status: [404] },
			},
			{
				name: 'unknown query on a file',
				path: '/ontology/agentic-architecture?utm_source=x',
				headers: navigation,
				expect: { answeredBy: 'file', status: 200 },
			},
			{
				name: 'reader state, crawler',
				path: '/ontology?perspective=wheel&q=cache',
				headers: { 'user-agent': CRAWLER },
				expect: { answeredBy: 'function', status: [302, 307] },
			},
			{
				name: 'unknown perspective',
				path: '/ontology?perspective=nonsense',
				headers: navigation,
				expect: { answeredBy: 'function', status: 308 },
			},
			{
				name: 'sitemap index with a query',
				path: '/sitemap.xml?n=1',
				expect: { answeredBy: 'file', status: 200 },
			},
			{
				name: 'blog sitemap with a query',
				path: '/sitemap-blog.xml?n=1',
				expect: { answeredBy: 'function', status: 308, cdnCached: true },
			},
			{
				name: 'reader state read in the browser',
				path: '/ontology/agentic-architecture?view=anatomy',
				headers: { 'user-agent': CRAWLER },
				expect: { answeredBy: 'file', status: 200 },
			},
			{
				name: 'unknown address',
				path: '/no-such-page',
				headers: navigation,
				expect: { answeredBy: 'function', status: 404 },
			},
		],
	},
	{
		name: 'render budget (request state)',
		cases: [
			{
				name: 'Atlas perspective, browser',
				path: '/ontology?perspective=wheel',
				headers: navigation,
				expect: { answeredBy: 'function', status: 200 },
			},
		],
		// Past the budget an anonymous visitor is sent to the page's file; a signed-in one gets a 503.
		repeat: { times: 61, refused: { answeredBy: 'function', status: 307 } },
	},
	{
		name: 'dependencies unavailable',
		cases: [
			{
				name: 'blog (database)',
				path: '/blog',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
			{
				name: 'search (database)',
				path: '/search?q=cache',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
			{
				name: 'relational showcase',
				path: '/showcases/db/relational/connection',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
			{
				name: 'cache showcase (Redis)',
				path: '/showcases/db/cache/connection',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
			{
				name: 'graph showcase (Neo4j)',
				path: '/showcases/db/graph/connection',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
			{
				name: 'feedback page',
				path: '/feedback',
				headers: navigation,
				expect: { answeredBy: 'function', status: [200, 500, 503] },
			},
		],
	},
	{
		name: 'dynamic render budget',
		cases: [
			{
				name: 'search, browser',
				path: '/search?q=budget',
				headers: navigation,
				expect: { answeredBy: 'function', status: 200 },
			},
		],
		repeat: { times: 61, refused: { answeredBy: 'function', status: [429, 503] } },
	},
];

function flag(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

interface Outcome {
	group: string;
	name: string;
	path: string;
	status: number;
	answeredBy: string;
	bytes: number;
	ms: number;
	ok: boolean;
}

interface Stats {
	file: number;
	function: number;
	route: number;
	fileBytes: number;
	functionBytes: number;
	functionCpuMs: number;
}

const accepts = (expected: ProbeCase['expect'], status: number, answeredBy: string, cacheControl: string) =>
	answeredBy === expected.answeredBy &&
	([expected.status].flat() as number[]).includes(status) &&
	(!expected.cdnCached || /s-maxage=[1-9]/.test(cacheControl));

async function send(origin: string, group: string, probe: ProbeCase, expected = probe.expect): Promise<Outcome> {
	const started = performance.now();
	const response = await fetch(origin + probe.path, { headers: probe.headers, redirect: 'manual' });
	const bytes = (await response.arrayBuffer()).byteLength;
	const answeredBy = response.headers.get('x-answered-by') ?? 'unknown';
	const ms = Math.round(performance.now() - started);
	const { name, path } = probe;
	const ok = accepts(expected, response.status, answeredBy, response.headers.get('cache-control') ?? '');
	return { group, name, path, status: response.status, answeredBy, bytes, ms, ok };
}

if (process.argv[1]?.endsWith('readiness-probe.ts')) {
	const origin = flag('origin') ?? 'http://localhost:4180';
	if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)) {
		console.error('readiness-probe: local origins only. It sends budget-exhausting load.');
		process.exit(2);
	}
	const stats = async (reset = false): Promise<Stats> =>
		(await fetch(`${origin}/__build-output/${reset ? 'reset' : 'stats'}`)).json() as Promise<Stats>;

	const outcomes: Outcome[] = [];
	const totals: Record<string, Stats> = {};
	const statusCounts: Record<string, Record<number, number>> = {};
	for (const group of GROUPS) {
		await stats(true);
		if (group.repeat) {
			const [probe] = group.cases;
			const counts: Record<number, number> = {};
			const last = group.repeat.times - 1;
			for (let i = 0; i <= last; i++) {
				const named = { ...probe, name: `${probe.name} #${i + 1}` };
				const outcome = await send(origin, group.name, named, i === last ? group.repeat.refused : probe.expect);
				counts[outcome.status] = (counts[outcome.status] ?? 0) + 1;
				if (i === 0 || i === last) outcomes.push(outcome);
			}
			statusCounts[group.name] = counts;
		} else {
			for (const probe of group.cases) outcomes.push(await send(origin, group.name, probe));
		}
		totals[group.name] = await stats();
	}

	if (process.argv.includes('--json')) {
		console.log(JSON.stringify({ origin, outcomes, statusCounts, totals }, null, 2));
	} else {
		for (const outcome of outcomes) {
			const mark = outcome.ok ? 'ok ' : 'BAD';
			console.log(
				`${mark} ${outcome.group.padEnd(30)} ${outcome.name.padEnd(42)} ${outcome.status} ${outcome.answeredBy.padEnd(8)} ${String(outcome.bytes).padStart(7)} B ${String(outcome.ms).padStart(5)} ms`,
			);
		}
		console.log('\ngroup                          files  runs  file bytes  function bytes  function CPU ms');
		for (const [name, total] of Object.entries(totals)) {
			console.log(
				`${name.padEnd(30)} ${String(total.file).padStart(6)} ${String(total.function).padStart(5)} ${String(total.fileBytes).padStart(11)} ${String(total.functionBytes).padStart(15)} ${total.functionCpuMs.toFixed(0).padStart(16)}`,
			);
		}
		for (const [name, counts] of Object.entries(statusCounts))
			console.log(`${name}: statuses ${JSON.stringify(counts)}`);
	}
	process.exit(outcomes.every((outcome) => outcome.ok) ? 0 : 1);
}
