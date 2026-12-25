import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { publishedAddresses } from '../access-cost.ts';
import { BROWSER_CLIENT, type CrawlSite, type OutboundCall, type SiteAnswer } from '../crawl-regression.ts';
import { readable } from '../request-replay.ts';
import { CAPABILITIES } from './capabilities.ts';
import type { ConfigurationName } from './configurations.ts';
import { openSite, tally, visitorOf } from './local-site.ts';
import type { CapabilityOutcome } from './visitor-requests.ts';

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

const LANGUAGES = ['/', '/de', '/ru'];
const LIMITED = { address: '/api/captcha/challenge', requests: 30 };

async function limitOfOneInstance(site: CrawlSite, requests: number): Promise<number> {
	let status = 0;
	for (let sent = 0; sent < requests; sent++)
		status = (await site.answer(LIMITED.address, BROWSER_CLIENT, true)).status;
	return status;
}

async function measure(name: ConfigurationName, workDirectory: string): Promise<Measurement> {
	const local = await openSite(name, workDirectory);
	const { site, functions, unanswered } = local;
	const { visitor, received, forget } = visitorOf(local);

	const capabilities: CapabilityResult[] = [];
	for (const { name: capability, use } of CAPABILITIES) {
		forget();
		let verdict = await use(visitor);
		const sent = received();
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
