import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	BROWSER_CLIENT,
	buildOutputSite,
	CRAWLER_CLIENT,
	type CrawlClient,
	type CrawlSite,
	type SiteAnswer,
} from '../crawl-regression.ts';
import { CAPABILITIES } from '../infrastructure-footprint/capabilities.ts';
import { startPostgres } from '../infrastructure-footprint/local-postgres.ts';
import { readable } from '../request-replay.ts';
import { ARCHITECTURES, type ArchitectureName } from './architectures.ts';
import {
	ACCOUNT_SHELL,
	dataAddress,
	isPageData,
	JOURNEY,
	MINTED_PER_PAGE,
	mintedAddresses,
	type PublishedLink,
	STATEFUL_REQUESTS,
} from './workloads.ts';

export interface Tally {
	requests: number;
	files: number;
	redirects: number;
	runs: number;
	fileBytes: number;
	functionBytes: number;
	statements: number;
	cpuMs: number;
}

export interface CrawlMeasurement {
	requests: number;
	files: number;
	redirects: number;
	runs: number;
	fileBytes: number;
	/** Of the runs that were made: every one of the declared table, of another up to `RUN_ALL`, else an even sample. */
	sampled: number;
	bytesPerRun: number;
	/** Of a run on a warm instance. */
	meanCpuMs: number;
	statuses: Record<string, number>;
}

export interface DeliveryMeasurement {
	architecture: ArchitectureName;
	crawl: CrawlMeasurement;
	/** Published links a function answers with "not found". */
	deadLinks: PublishedLink[];
	minted: { requests: number; runs: number; rendered: number };
	documents: Tally;
	navigations: Tally;
	words: Record<string, string>;
	wrong: string[];
	leaks: string[];
}

const RUN_ALL = 600;
const SAMPLE = 60;
const DEFERRED_WORK_MS = 25;
const MAX_HOPS = 3;
const READER_ADDRESS = 'reader@example.test';

const emptyTally = (): Tally => ({
	requests: 0,
	files: 0,
	redirects: 0,
	runs: 0,
	fileBytes: 0,
	functionBytes: 0,
	statements: 0,
	cpuMs: 0,
});
const round = (value: number) => Math.round(value * 10) / 10;

async function timed(ask: () => Promise<SiteAnswer>): Promise<[SiteAnswer, number]> {
	const before = process.cpuUsage();
	const answer = await ask();
	if (answer.answeredBy === 'function') await new Promise((done) => setTimeout(done, DEFERRED_WORK_MS));
	const { user, system } = process.cpuUsage(before);
	return [answer, (user + system) / 1000];
}

async function crawled(
	site: CrawlSite,
	links: readonly PublishedLink[],
	runAtMost: number,
): Promise<[CrawlMeasurement, PublishedLink[]]> {
	const count = { file: 0, route: 0, function: 0 };
	let fileBytes = 0;
	const answeredByFunction: PublishedLink[] = [];
	const deadLinks: PublishedLink[] = [];
	for (const link of links) {
		const answer = await site.answer(link.address, CRAWLER_CLIENT, false);
		count[answer.answeredBy]++;
		fileBytes += answer.bytes;
		if (answer.answeredBy === 'function') answeredByFunction.push(link);
		else if (answer.status === 404) deadLinks.push(link);
	}
	const stride = answeredByFunction.length > runAtMost ? answeredByFunction.length / SAMPLE : 1;
	const run = answeredByFunction.filter((_, index) => Math.floor(index / stride) !== Math.floor((index - 1) / stride));
	const statuses: Record<string, number> = {};
	const cpu: number[] = [];
	let bytes = 0;
	for (const link of run) {
		const [answer, cpuMs] = await timed(() => site.answer(link.address, CRAWLER_CLIENT, true));
		statuses[answer.status] = (statuses[answer.status] ?? 0) + 1;
		if (answer.status === 404) deadLinks.push(link);
		if (!answer.coldStart) cpu.push(cpuMs);
		bytes += answer.bytes;
	}
	const measured: CrawlMeasurement = {
		requests: links.length,
		files: count.file,
		redirects: count.route,
		runs: count.function,
		fileBytes,
		sampled: run.length,
		bytesPerRun: run.length ? Math.round(bytes / run.length) : 0,
		meanCpuMs: round(cpu.reduce((total, ms) => total + ms, 0) / Math.max(1, cpu.length)),
		statuses,
	};
	return [measured, deadLinks];
}

async function minted(site: CrawlSite): Promise<DeliveryMeasurement['minted']> {
	const result = { requests: 0, runs: 0, rendered: 0 };
	for (const start of mintedAddresses()) {
		let address: string | null = start;
		for (let hop = 0; address && hop <= MAX_HOPS; hop++) {
			const answer: SiteAnswer = await site.answer(address, CRAWLER_CLIENT, true);
			result.requests++;
			if (answer.answeredBy === 'function') {
				result.runs++;
				if (answer.status === 200 && address.includes('minted')) result.rendered++;
			}
			address = answer.location ? new URL(answer.location, `http://localhost${address}`).pathname : null;
		}
	}
	return result;
}

async function signIn(site: CrawlSite, mails: readonly string[]): Promise<CrawlClient> {
	const visitor = {
		session: undefined as string | undefined,
		ask: async (address: string, client = BROWSER_CLIENT, request?: Parameters<CrawlSite['answer']>[3]) =>
			(await timed(() => site.answer(address, client, true, request)))[0],
		lastMail: () => mails.at(-1),
	};
	const signingIn = CAPABILITIES.find(({ name }) => name === 'Sign in with an e-mailed code');
	const signedIn = await signingIn?.use(visitor);
	if (signedIn?.outcome !== 'served' || !visitor.session) throw new Error(`could not sign in: ${signedIn?.loss}`);
	return { name: 'signed in', headers: { ...BROWSER_CLIENT.headers, cookie: visitor.session } };
}

const [name, outputDirectory, workDirectory] = process.argv.slice(2);
const architecture = ARCHITECTURES.find((candidate) => candidate.name === name);
if (!architecture) throw new Error(`unknown architecture ${name}`);
const links = JSON.parse(readFileSync(join(workDirectory, 'links.json'), 'utf-8')) as PublishedLink[];

const postgres = await startPostgres(
	join(workDirectory, 'database.tar'),
	readFileSync(join(workDirectory, 'search-path.txt'), 'utf-8'),
);
const mails: string[] = [];
const site = buildOutputSite(
	outputDirectory,
	undefined,
	async ({ service, host }, request) => {
		if (service === 'database') return postgres(request);
		if (host === 'api.resend.com') {
			mails.push(((await request.json()) as { html: string }).html);
			return Response.json({ id: 'local' });
		}
		throw new TypeError('fetch failed');
	},
	architecture.route,
);

const reader = await signIn(site, mails);
const leaks: string[] = [];
const words: Record<string, string> = {};

async function count(tally: Tally, address: string): Promise<SiteAnswer> {
	await site.answer(address, reader, true);
	const [answer, cpuMs] = await timed(() => site.answer(address, reader, true));
	tally.requests++;
	if (answer.answeredBy === 'file') {
		tally.files++;
		tally.fileBytes += answer.bytes;
	} else if (answer.answeredBy === 'function') {
		tally.runs++;
		tally.functionBytes += answer.bytes;
		tally.cpuMs = round(tally.cpuMs + cpuMs);
	} else tally.redirects++;
	tally.statements += answer.serviceCalls.filter(({ service }) => service === 'database').length;
	const personal = answer.body.includes(READER_ADDRESS);
	if (personal && answer.answeredBy === 'file') leaks.push(`${address}: a file holds the reader's address`);
	if (personal && !/private|no-store/.test(answer.headers['cache-control'] ?? ''))
		leaks.push(`${address}: a personal answer says cache-control ${answer.headers['cache-control'] ?? '(none)'}`);
	return answer;
}

const documents = emptyTally();
const navigations = emptyTally();
const wrong: string[] = [];
for (const address of JOURNEY) {
	const page = await count(documents, address);
	if (page.status !== 200) wrong.push(`${address} answers ${page.status}`);
	words[address] = readable(page.body);
	if (page.answeredBy === 'file') {
		const shell = await count(documents, ACCOUNT_SHELL);
		if (shell.status !== 200) wrong.push(`${ACCOUNT_SHELL} answers ${shell.status}`);
	}
	const data = await count(navigations, dataAddress(address));
	if (!isPageData(data)) wrong.push(`${dataAddress(address)} is not the data of a page`);
}
for (const { name: request, address, client, holds } of STATEFUL_REQUESTS)
	if (!holds(await site.answer(address, client, true))) wrong.push(request);

const mintedRequests = await minted(site);
if (mintedRequests.rendered > 0)
	wrong.push(`${mintedRequests.rendered} minted addresses rendered (${MINTED_PER_PAGE} a page asked)`);
const [crawl, deadLinks] = await crawled(
	site,
	links,
	architecture.name === 'declared' ? Number.POSITIVE_INFINITY : RUN_ALL,
);
const measurement: DeliveryMeasurement = {
	architecture: architecture.name,
	crawl,
	deadLinks,
	minted: mintedRequests,
	documents,
	navigations,
	words,
	wrong,
	leaks,
};
process.stdout.write(JSON.stringify(measurement), () => process.exit(0));
