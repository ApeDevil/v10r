/**
 *   node --experimental-strip-types scripts/cost/bundle-duplicates/compare-behavior.ts <wired output> <trial output>
 *
 * Compares two builds of one commit: routing table, every published file, and the answers of the
 * functions to the docs Markdown requests, the docs pages, the published pages and the search.
 * The wired build is asked twice, so an answer that changes by itself is reported apart.
 */
import { type ChildProcess, fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { globSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publishedAddresses } from '../access-cost.ts';
import {
	BROWSER_CLIENT,
	buildOutputSite,
	CRAWLER_CLIENT,
	type CrawlClient,
	placeholderEnvironment,
} from '../crawl-regression.ts';

const LANGUAGES = ['', '/de', '/ru'];
/** Without a remembered style every first visit is dealt a random one. */
const STYLE = `v10r_style=${encodeURIComponent('{"pid":"P1","tid":"T1","rid":"R1","v":1}')}`;
const styled = ({ name, headers }: CrawlClient, cookie = ''): CrawlClient => ({
	name,
	headers: { ...headers, cookie: `${STYLE}${cookie}` },
});
const BROWSER = styled(BROWSER_CLIENT);
const CRAWLER = styled(CRAWLER_CLIENT);
/** The one kind of visitor whose public pages are rendered by a function. */
const RENDERED = styled({ ...BROWSER_CLIENT, name: 'debug pairing' }, '; v10r_debug_owner=1');
const AGENT = styled({ name: 'agent', headers: { 'user-agent': 'agent/1.0', accept: 'text/markdown' } });
const PLAIN = styled({ name: 'plain', headers: { 'user-agent': 'agent/1.0', accept: '*/*' } });
const RESTRICTED_DOCS = ['/docs/blueprint/README.md', '/docs/guides/emojis.md', '/docs/naming.md', '/docs/no-such.md'];
const SEARCHES = ['rate', 'markdown layer', 'function bundle', 'no-such-word-anywhere'].flatMap((words) =>
	['en', 'de'].map((locale) => `/api/search?q=${encodeURIComponent(words)}&locale=${locale}`),
);

/** Longer than any per-minute allowance leaves between two requests, so no answer depends on the machine's pace. */
const MILLIS_BETWEEN_REQUESTS = 5_000;
const CLOCK_START = Date.UTC(2026, 11, 25);

export interface Answer {
	answeredBy: string;
	status: number;
	digest: string;
}

export type Answers = Record<string, Answer>;

const PER_REQUEST_HEADERS = ['etag', 'content-length', 'server-timing', 'date'];
/** Nonces and drawn ids are random per render. */
export const steady = (text: string) =>
	text
		.replace(/nonce(?:-|=")[A-Za-z0-9+/=_-]+/g, 'nonce')
		.replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g, 'uuid')
		.replace(/__sveltekit_\w+/g, '__sveltekit')
		.replace(/\b(grid|kamon)-[a-z0-9]{5,8}\b/g, '$1');

export function differences(wired: Answers, repeated: Answers, trial: Answers) {
	const names = [...new Set([...Object.keys(wired), ...Object.keys(trial)])];
	const same = (a?: Answer, b?: Answer) => a?.digest === b?.digest && a?.answeredBy === b?.answeredBy;
	const unsteady = names.filter((name) => !same(wired[name], repeated[name]));
	return { unsteady, changed: names.filter((name) => !unsteady.includes(name) && !same(wired[name], trial[name])) };
}

export function fileDigests(output: string): Record<string, string> {
	const root = join(output, 'static');
	const files = globSync('**/*', { cwd: root }).filter((path) => statSync(join(root, path)).isFile());
	return Object.fromEntries(
		files.map((path) => [
			path,
			createHash('sha256')
				.update(steady(readFileSync(join(root, path), 'latin1')))
				.digest('hex'),
		]),
	);
}

async function answersOf(output: string): Promise<Answers> {
	placeholderEnvironment();
	const site = buildOutputSite(output);
	const sitemap = readFileSync(join(output, 'static/sitemap-pages.xml'), 'utf-8');
	const published = await publishedAddresses(
		site,
		[sitemap],
		LANGUAGES.map((prefix) => prefix || '/'),
	);
	const markdown = globSync('docs/**/*.md', { cwd: join(output, 'static') }).map((path) => `/${path}`);
	const pages = markdown.map((path) => path.slice(0, -'.md'.length));
	const requests: [CrawlClient, string][] = [
		...published.flatMap((address): [CrawlClient, string][] => [
			[BROWSER, address],
			[CRAWLER, address],
			[RENDERED, address],
		]),
		...pages.flatMap((page): [CrawlClient, string][] => [
			[AGENT, page],
			[AGENT, `/de${page}`],
			[RENDERED, page],
		]),
		...[...markdown, ...RESTRICTED_DOCS].flatMap((path): [CrawlClient, string][] => [
			[PLAIN, path],
			[RENDERED, path],
			[PLAIN, `/ru${path}`],
			[PLAIN, `${path}/__data.json`],
		]),
		...SEARCHES.map((address): [CrawlClient, string] => [PLAIN, address]),
	];
	const answers: Answers = {};
	let clock = CLOCK_START;
	Date.now = () => clock;
	for (const [client, address] of requests) {
		const name = `${client.name} ${address}`;
		if (answers[name]) continue;
		clock += MILLIS_BETWEEN_REQUESTS;
		const answer = await site.answer(address, client, true);
		const headers = Object.entries(answer.headers).filter(([header]) => !PER_REQUEST_HEADERS.includes(header));
		const said = [answer.status, answer.location, steady(JSON.stringify(headers)), steady(answer.body)];
		answers[name] = {
			answeredBy: answer.answeredBy,
			status: answer.status,
			digest: createHash('sha256').update(JSON.stringify(said)).digest('hex'),
		};
	}
	return answers;
}

if (process.send && process.argv[2] === '--answers') {
	const answers = await answersOf(process.argv[3]);
	process.send(answers, () => process.exit(0));
} else if (import.meta.main) {
	const [wired, trial] = process.argv.slice(2, 4).map((path) => resolve(path));
	const askedOf = async (output: string): Promise<Answers> => {
		const child: ChildProcess = fork(import.meta.filename, ['--answers', output]);
		const ended = once(child, 'exit').then(([code]) => {
			throw new Error(`${output}: ended with ${code} before it answered`);
		});
		ended.catch(() => {});
		const [answers] = await Promise.race([once(child, 'message'), ended]);
		return answers as Answers;
	};
	const [first, repeated, tried] = await Promise.all([askedOf(wired), askedOf(wired), askedOf(trial)]);
	const { unsteady, changed } = differences(first, repeated, tried);
	const tally: Record<string, number> = {};
	for (const { answeredBy, status } of Object.values(first))
		tally[`${answeredBy} ${status}`] = (tally[`${answeredBy} ${status}`] ?? 0) + 1;
	const [wiredFiles, trialFiles] = [fileDigests(wired), fileDigests(trial)];
	const fileNames = [...new Set([...Object.keys(wiredFiles), ...Object.keys(trialFiles)])];
	const changedFiles = fileNames.filter((path) => wiredFiles[path] !== trialFiles[path]);
	const table = (output: string) => readFileSync(join(output, 'config.json'), 'utf-8');
	const report = {
		routingTableIdentical: table(wired) === table(trial),
		files: { compared: fileNames.length, changed: changedFiles },
		requests: {
			compared: Object.keys(first).length,
			tally,
			unsteady,
			changed,
		},
	};
	console.log(JSON.stringify(report, null, '\t'));
	process.exit(changed.length > 0 || !report.routingTableIdentical ? 1 : 0);
}
