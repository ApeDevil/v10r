import { type CrawlClient, type CrawlSite, functionFamily, linkedAddresses } from '../crawl-regression.ts';

export interface WalkLimits {
	maxAddresses: number;
	/** File addresses for each distinct file: a page asked for under many queries raises it. */
	maxAddressesPerFile: number;
	maxFunctionRuns: number;
	maxDepth: number;
}

/** The most addresses of one function family a walk may reach: `fixed`, and `perPost` more for each blog post. */
export interface FamilyCeiling {
	fixed: number;
	perPost?: number;
	reason: string;
}

export interface WalkPlan {
	starts: readonly string[];
	client: CrawlClient;
	limits: WalkLimits;
	languages: number;
	posts: number;
	/** Function families with a route parameter or a query. Any other route has one address a language. */
	ceilings: Readonly<Record<string, FamilyCeiling>>;
	/** Addresses counted but not asked for. */
	unasked?: RegExp;
}

export interface FamilyRuns {
	runs: number;
	rendered: number;
	example: string;
	linkedFrom: string | null;
}

export interface WalkReport {
	client: string;
	posts: number;
	requests: number;
	files: number;
	distinctFiles: number;
	redirects: number;
	unasked: number;
	functionRuns: number;
	rendered: number;
	/** Links in the pages read, repeats included: what a client without a memory would ask for. */
	links: number;
	deepest: number;
	families: Record<string, FamilyRuns>;
	serverErrors: { address: string; status: number }[];
	truncated: string | null;
}

/**
 * Asks for every address a client reaches from `starts`, each one once, and reads the links of files,
 * of redirects and of the pages functions render. Honours no robots rule.
 */
export async function walkSite(site: CrawlSite, plan: WalkPlan): Promise<WalkReport> {
	const { limits } = plan;
	const found = new Map<string, { depth: number; from: string | null }>(
		plan.starts.map((address) => [address, { depth: 0, from: null }]),
	);
	const read = new Set<string>();
	const report: WalkReport = {
		client: plan.client.name,
		posts: plan.posts,
		requests: 0,
		files: 0,
		distinctFiles: 0,
		redirects: 0,
		unasked: 0,
		functionRuns: 0,
		rendered: 0,
		links: 0,
		deepest: 0,
		families: {},
		serverErrors: [],
		truncated: null,
	};
	for (const [address, { depth, from }] of found) {
		if (plan.unasked?.test(address)) {
			report.unasked++;
			continue;
		}
		const over =
			(depth > limits.maxDepth && `depth ${limits.maxDepth}`) ||
			(report.requests >= limits.maxAddresses && `${limits.maxAddresses} addresses`) ||
			(report.functionRuns >= limits.maxFunctionRuns && `${limits.maxFunctionRuns} function runs`);
		if (over) {
			report.truncated = `stopped at ${over} with ${found.size - report.requests - report.unasked} address(es) left, next ${address}`;
			break;
		}
		report.requests++;
		report.deepest = depth;
		const answer = await site.answer(address, plan.client, true);
		let page = answer.contentType.includes('html') ? answer.body : '';
		if (answer.answeredBy === 'file') {
			report.files++;
			if (read.has(answer.target as string)) page = '';
			read.add(answer.target as string);
		} else if (answer.answeredBy === 'function') {
			report.functionRuns++;
			const family = functionFamily(answer.target as string, address);
			report.families[family] ??= { runs: 0, rendered: 0, example: address, linkedFrom: from };
			report.families[family].runs++;
			if (answer.status === 200) {
				report.rendered++;
				report.families[family].rendered++;
			}
			if (answer.status >= 500) report.serverErrors.push({ address, status: answer.status });
		} else report.redirects++;
		if (answer.location) page = `<a href="${answer.location}">`;
		for (const link of linkedAddresses(page, address)) {
			report.links++;
			if (!found.has(link)) found.set(link, { depth: depth + 1, from: address });
		}
	}
	report.distinctFiles = read.size;
	return report;
}

export function ceilingOf(plan: WalkPlan, family: string): number | null {
	const declared = plan.ceilings[family];
	if (declared) return declared.fixed + (declared.perPost ?? 0) * plan.posts;
	const [route, query] = family.split('?');
	const hasParameter = /\[/.test(route.replace('[[locale=locale]]', ''));
	return query || hasParameter ? null : plan.languages;
}

export function walkFailures(report: WalkReport, plan: WalkPlan): string[] {
	const label = `${report.client}, ${report.posts} posts`;
	const failures: string[] = [];
	if (report.truncated)
		failures.push(
			`${label}: the walk was cut short: ${report.truncated}. Pages link to ever new addresses, or a family below grew.`,
		);
	const addressesPerFile = report.files / Math.max(1, report.distinctFiles);
	if (addressesPerFile > plan.limits.maxAddressesPerFile)
		failures.push(
			`${label}: ${report.files} addresses for ${report.distinctFiles} files, ${addressesPerFile.toFixed(1)} each, ceiling ${plan.limits.maxAddressesPerFile}`,
		);
	for (const [family, { runs, example, linkedFrom }] of Object.entries(report.families)) {
		const ceiling = ceilingOf(plan, family);
		if (ceiling !== null && runs <= ceiling) continue;
		const allowed = ceiling === null ? 'not declared' : `ceiling ${ceiling}`;
		failures.push(
			`${label}: ${runs} function run(s) of ${family}, ${allowed}, e.g. ${example} linked from ${linkedFrom ?? 'the sitemap or a home page'}`,
		);
	}
	for (const { address, status } of report.serverErrors)
		failures.push(`${label}: ${address} answered ${status}, so its links were not walked`);
	return failures;
}
