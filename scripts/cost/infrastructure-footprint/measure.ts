import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publishedAddresses } from '../access-cost.ts';
import {
	BROWSER_CLIENT,
	buildOutputSite,
	type CrawlSite,
	type OutboundCall,
	type SiteAnswer,
} from '../crawl-regression.ts';
import { readable } from '../request-replay.ts';
import { CAPABILITIES, type CapabilityOutcome, type Visitor } from './capabilities.ts';
import { CONFIGURATIONS, type ConfigurationName } from './configurations.ts';
import { startPostgres } from './local-postgres.ts';
import { answerRedis } from './redis-process.ts';

export interface PageResult {
	answeredBy: SiteAnswer['answeredBy'];
	status: number;
	/** What the page says, to compare it with the same page of another configuration. */
	words: string;
	calls: Partial<Record<OutboundCall['service'], number>>;
}

export interface CapabilityResult extends CapabilityOutcome {
	name: string;
	functionRuns: number;
	calls: Partial<Record<OutboundCall['service'], number>>;
}

export interface Measurement {
	configuration: ConfigurationName;
	addresses: number;
	files: number;
	redirects: number;
	functions: number;
	pages: Record<string, PageResult>;
	capabilities: CapabilityResult[];
	/** What one instance answers once its limit is used up; null without functions. */
	spentLimitStatus: number | null;
	/** Hosts a function called that no local service stands in for. */
	unanswered: Record<string, number>;
}

const DEFERRED_WORK_MS = 25;
const LANGUAGES = ['/', '/de', '/ru'];
const LIMITED = { address: '/api/captcha/challenge', requests: 30 };
const tally = (calls: readonly OutboundCall[]) => {
	const counts: Partial<Record<OutboundCall['service'], number>> = {};
	for (const { service } of calls) counts[service] = (counts[service] ?? 0) + 1;
	return counts;
};

async function openSite(name: ConfigurationName, workDirectory: string) {
	const configuration = CONFIGURATIONS.find((candidate) => candidate.name === name);
	if (!configuration) throw new Error(`unknown configuration ${name}`);
	const { functions, services } = configuration;
	const postgres = services.includes('postgres')
		? await startPostgres(
				join(workDirectory, 'database.tar'),
				readFileSync(join(workDirectory, 'search-path.txt'), 'utf-8'),
			)
		: null;
	const mails: string[] = [];
	const unanswered: Record<string, number> = {};
	globalThis.WebSocket = class {
		constructor(url: string) {
			throw new Error(`footprint: no local stand-in for the socket ${url}`);
		}
	} as unknown as typeof WebSocket;
	const site = buildOutputSite(resolve('.vercel/output'), undefined, async (call, request) => {
		if (call.service === 'database' && postgres) return postgres(request);
		if (call.service === 'redis' && services.includes('redis'))
			return answerRedis(join(workDirectory, 'redis.sock'), request);
		if (call.host === 'api.resend.com' && services.includes('mail')) {
			mails.push(((await request.json()) as { html: string }).html);
			return Response.json({ id: 'local' });
		}
		unanswered[call.host] = (unanswered[call.host] ?? 0) + 1;
		throw new TypeError('fetch failed');
	});
	return { site, functions, mails, unanswered };
}

async function limitOfOneInstance(site: CrawlSite, requests: number): Promise<number> {
	let status = 0;
	for (let sent = 0; sent < requests; sent++)
		status = (await site.answer(LIMITED.address, BROWSER_CLIENT, true)).status;
	return status;
}

async function measure(name: ConfigurationName, workDirectory: string): Promise<Measurement> {
	const { site, functions, mails, unanswered } = await openSite(name, workDirectory);
	let sent: SiteAnswer[] = [];
	const visitor: Visitor = {
		async ask(address, client = BROWSER_CLIENT, request) {
			const routed = await site.answer(address, client, functions, request);
			const answer = routed.answeredBy === 'function' && !functions ? { ...routed, status: 404 } : routed;
			if (answer.answeredBy === 'function') await new Promise((done) => setTimeout(done, DEFERRED_WORK_MS));
			sent.push(answer);
			return answer;
		},
		lastMail: () => mails.at(-1),
	};

	const capabilities: CapabilityResult[] = [];
	for (const { name: capability, use } of CAPABILITIES) {
		sent = [];
		let verdict = await use(visitor);
		if (!functions && sent.some(({ answeredBy }) => answeredBy === 'function')) verdict = { outcome: 'unsupported' };
		capabilities.push({
			name: capability,
			...verdict,
			functionRuns: functions ? sent.filter(({ answeredBy }) => answeredBy === 'function').length : 0,
			calls: tally(sent.flatMap(({ serviceCalls }) => serviceCalls)),
		});
	}

	const sitemap = readFileSync(resolve('.vercel/output/static/sitemap-pages.xml'), 'utf-8');
	const addresses = await publishedAddresses(site, [sitemap], LANGUAGES);
	const pages: Record<string, PageResult> = {};
	const counts = { file: 0, route: 0, function: 0 };
	for (const address of addresses) {
		const routed = await site.answer(address, BROWSER_CLIENT, false);
		counts[routed.answeredBy]++;
		if (routed.answeredBy !== 'function' || /^\/(?:de|ru)(?:\/|$)/.test(address)) continue;
		if (!functions) {
			pages[address] = { answeredBy: 'function', status: 404, words: '', calls: {} };
			continue;
		}
		await visitor.ask(address);
		const answer = await visitor.ask(address);
		pages[address] = {
			answeredBy: answer.answeredBy,
			status: answer.status,
			words: readable(answer.body),
			calls: tally(answer.serviceCalls),
		};
	}
	const spentLimitStatus = functions ? await limitOfOneInstance(site, LIMITED.requests + 1) : null;
	return {
		configuration: name,
		addresses: addresses.length,
		files: counts.file,
		redirects: counts.route,
		functions: counts.function,
		pages,
		capabilities,
		spentLimitStatus,
		unanswered,
	};
}

const [name, workDirectory, mode] = process.argv.slice(2);
const { functions, site } = mode === 'second-instance' ? await openSite(name as ConfigurationName, workDirectory) : {};
const result =
	site && functions ? await limitOfOneInstance(site, 1) : await measure(name as ConfigurationName, workDirectory);
process.stdout.write(JSON.stringify(result), () => process.exit(0));
