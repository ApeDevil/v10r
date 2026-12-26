/** Renders the pages that read the database, on a Postgres inside this process, and prints them as JSON. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BROWSER_CLIENT, buildOutputSite } from '../../cost/crawl-regression.ts';
import { startPostgres } from '../../cost/infrastructure-footprint/local-postgres.ts';
import { publishPosts } from '../../cost/site-walk/synthetic-blog.ts';

const [workDirectory, addresses] = process.argv.slice(2);
const postgres = await startPostgres(
	join(workDirectory, 'database.tar'),
	readFileSync(join(workDirectory, 'search-path.txt'), 'utf-8'),
);
await publishPosts(postgres, 2);
const site = buildOutputSite(resolve('.vercel/output'), undefined, async ({ service }, request) => {
	if (service === 'database') return postgres.answer(request);
	throw new TypeError('fetch failed');
});
const pages: Record<string, { status: number; body: string }> = {};
/** A query deadline passes on a busy machine before a cold function has its first answer. */
const ATTEMPTS = 3;
for (const address of addresses.split(','))
	for (let attempt = 0; attempt < ATTEMPTS && !(pages[address]?.status < 500); attempt += 1) {
		const { status, body } = await site.answer(address, BROWSER_CLIENT, true);
		pages[address] = { status, body };
	}
process.stdout.write(JSON.stringify(pages), () => process.exit(0));
