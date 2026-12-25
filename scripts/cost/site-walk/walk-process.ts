import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { publishedAddresses } from '../access-cost.ts';
import { BROWSER_CLIENT, buildOutputSite, CRAWLER_CLIENT, type CrawlSite } from '../crawl-regression.ts';
import { type LocalPostgres, startPostgres } from '../infrastructure-footprint/local-postgres.ts';
import { CEILINGS, EXPLAINER_STATES, LANGUAGES, limitsFor } from './plan.ts';
import { type PlantedRegression, planted } from './planted.ts';
import { publishPosts } from './synthetic-blog.ts';
import { type WalkPlan, walkFailures, walkSite } from './walk.ts';

/** Slow enough for the render budget of an instance (60 a minute), which would hide links behind a refusal. */
const MILLIS_BETWEEN_REQUESTS = 2_000;

const [clientName, sizes, output, workDirectory, regression, explainerStates] = process.argv.slice(2);
const client = [CRAWLER_CLIENT, BROWSER_CLIENT].find(({ name }) => name === clientName);
if (!client) throw new Error(`unknown client ${clientName}`);

const clock = Date.now;
let waited = 0;
Date.now = () => clock() + waited;

let postgres: LocalPostgres;
const build = buildOutputSite(output, undefined, async ({ service }, request) => {
	if (service === 'database') return postgres.answer(request);
	throw new TypeError('fetch failed');
});
const paced: CrawlSite = {
	answer(...asked) {
		waited += MILLIS_BETWEEN_REQUESTS;
		return build.answer(...asked);
	},
};
const site = regression ? planted(paced, regression as PlantedRegression) : paced;

const walks = [];
for (const posts of sizes.split(',').map(Number)) {
	postgres = await startPostgres(
		join(workDirectory, 'database.tar'),
		readFileSync(join(workDirectory, 'search-path.txt'), 'utf-8'),
	);
	await publishPosts(postgres, posts);
	const blog = await paced.answer('/sitemap-blog.xml', client, true);
	const pages = readFileSync(join(output, 'static/sitemap-pages.xml'), 'utf-8');
	const plan: WalkPlan = {
		starts: await publishedAddresses(site, [pages, blog.body], LANGUAGES),
		client,
		limits: limitsFor(posts, explainerStates === 'asked'),
		languages: LANGUAGES.length,
		posts,
		ceilings: CEILINGS,
		unasked:
			client.name === EXPLAINER_STATES.client && explainerStates !== 'asked' ? EXPLAINER_STATES.addresses : undefined,
	};
	const startedAt = performance.now();
	const report = await walkSite(site, plan);
	walks.push({ report, failures: walkFailures(report, plan), millis: Math.round(performance.now() - startedAt) });
}
process.stdout.write(JSON.stringify(walks), () => process.exit(0));
