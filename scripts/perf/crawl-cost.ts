/**
 * Crawl-cost probe: what does a link-following crawler cost this deployment?
 *
 * Walks same-origin `<a href>` links breadth-first from the start paths, the way a crawler that
 * ignores nothing would, and reports per route family: how many distinct addresses it found, how
 * many of those the server rendered (a `200` with a body), how many bytes came back, and how much
 * CPU the server process burned doing it. Run it against a local production build
 * (`vite preview`), never against production: it is a load generator by design.
 *
 *   bun run scripts/perf/crawl-cost.ts --origin http://localhost:4173 --start /ontology/agentic-architecture \
 *     --scope /ontology --max 3000 --pid <preview pid> [--respect-robots] [--ua "<user agent>"]
 *
 * `--respect-robots` applies the served `/robots.txt` (the `*` group and the group naming the
 * user agent) and `rel="nofollow"`, which is what a well-behaved crawler does.
 * The cost incident behind it: docs/stack/ops/cost-safety.md.
 */
import { readFileSync } from 'node:fs';

function flag(name: string, fallback?: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? fallback : process.argv[at + 1];
}
const origin = flag('origin', 'http://localhost:4173') as string;
const starts = (flag('start', '/') as string).split(',');
const scope = flag('scope', '/') as string;
const max = Number(flag('max', '2000'));
const pid = flag('pid');
const userAgent = flag('ua', 'Mozilla/5.0 (compatible; crawl-cost-probe/1.0)') as string;
const respectRobots = process.argv.includes('--respect-robots');
const concurrency = Number(flag('concurrency', '8'));

/** CPU seconds (user + system) the process has used, from /proc; null when it cannot be read. */
function cpuSeconds(): number | null {
	if (!pid) return null;
	try {
		const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
		return (Number(fields[11]) + Number(fields[12])) / 100;
	} catch {
		return null;
	}
}

interface RobotsRule {
	allow: boolean;
	pattern: RegExp;
	length: number;
}

function robotsPattern(path: string): RegExp {
	const escaped = path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
	return new RegExp(`^${escaped.endsWith('\\$') ? `${escaped.slice(0, -2)}$` : escaped}`);
}

/** The rules of the group that names this agent, else the `*` group (RFC 9309: one group applies). */
function robotsRules(text: string, agent: string): RobotsRule[] {
	const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
	let current: { agents: string[]; rules: RobotsRule[] } | null = null;
	let lastWasAgent = false;
	for (const raw of text.split('\n')) {
		const line = raw.split('#')[0].trim();
		const colon = line.indexOf(':');
		if (colon === -1) continue;
		const key = line.slice(0, colon).trim().toLowerCase();
		const value = line.slice(colon + 1).trim();
		if (key === 'user-agent') {
			if (!current || !lastWasAgent) {
				current = { agents: [], rules: [] };
				groups.push(current);
			}
			current.agents.push(value.toLowerCase());
			lastWasAgent = true;
		} else if ((key === 'allow' || key === 'disallow') && current) {
			lastWasAgent = false;
			if (value) current.rules.push({ allow: key === 'allow', pattern: robotsPattern(value), length: value.length });
		}
	}
	const lower = agent.toLowerCase();
	const named = groups.filter((group) => group.agents.some((name) => name !== '*' && lower.includes(name)));
	const chosen = named.length > 0 ? named : groups.filter((group) => group.agents.includes('*'));
	return chosen.flatMap((group) => group.rules);
}

function allowedByRobots(rules: RobotsRule[], pathAndQuery: string): boolean {
	let best: RobotsRule | null = null;
	for (const rule of rules) {
		if (!rule.pattern.test(pathAndQuery)) continue;
		if (!best || rule.length > best.length || (rule.length === best.length && rule.allow)) best = rule;
	}
	return best ? best.allow : true;
}

const rules = respectRobots
	? robotsRules(await (await fetch(`${origin}/robots.txt`, { headers: { 'user-agent': userAgent } })).text(), userAgent)
	: [];

const seen = new Set<string>(starts);
const queue = [...starts];
const family = new Map<string, { addresses: number; rendered: number; redirected: number; bytes: number }>();
let fetched = 0;
let bytes = 0;
let rendered = 0;
let skippedByRobots = 0;
/** Who answered, when the server says so (`serve-build-output.ts` does): a file costs no invocation. */
const answeredBy: Record<string, number> = {};
const cpuBefore = cpuSeconds();
const startedAt = performance.now();

async function visit(address: string): Promise<void> {
	const response = await fetch(origin + address, {
		redirect: 'manual',
		headers: { 'user-agent': userAgent, accept: 'text/html' },
	});
	const body = await response.text();
	fetched++;
	bytes += body.length;
	const answered = response.headers.get('x-answered-by');
	if (answered) answeredBy[answered] = (answeredBy[answered] ?? 0) + 1;
	const path = address.split('?')[0];
	const entry = family.get(path) ?? { addresses: 0, rendered: 0, redirected: 0, bytes: 0 };
	entry.addresses++;
	entry.bytes += body.length;
	if (response.status >= 300 && response.status < 400) {
		entry.redirected++;
		const target = response.headers.get('location');
		if (target) enqueue(new URL(target, origin + address));
	} else if (response.status === 200 && body.length > 0) {
		entry.rendered++;
		rendered++;
	}
	family.set(path, entry);
	if (!(response.headers.get('content-type') ?? '').includes('text/html')) return;
	for (const match of body.matchAll(/<a\b([^>]*)>/g)) {
		const attributes = match[1];
		const href = /\bhref="([^"]*)"/.exec(attributes)?.[1];
		if (!href) continue;
		if (respectRobots && /\brel="[^"]*\bnofollow\b/.test(attributes)) continue;
		let url: URL;
		try {
			url = new URL(href.replaceAll('&amp;', '&'), origin + address);
		} catch {
			continue;
		}
		enqueue(url);
	}
}

function enqueue(url: URL): void {
	if (url.origin !== origin || !url.pathname.startsWith(scope)) return;
	const address = url.pathname + url.search;
	if (seen.has(address)) return;
	if (respectRobots && !allowedByRobots(rules, address)) {
		skippedByRobots++;
		seen.add(address);
		return;
	}
	seen.add(address);
	queue.push(address);
}

while (queue.length > 0 && fetched < max) {
	const batch = queue.splice(0, Math.min(concurrency, max - fetched));
	await Promise.all(batch.map((address) => visit(address).catch(() => undefined)));
}

const cpuAfter = cpuSeconds();
const top = [...family.entries()].sort((a, b) => b[1].addresses - a[1].addresses).slice(0, 8);
console.log(
	JSON.stringify(
		{
			userAgent,
			respectRobots,
			fetched,
			rendered,
			answeredBy: Object.keys(answeredBy).length > 0 ? answeredBy : undefined,
			stillQueued: queue.length,
			exhausted: queue.length === 0,
			skippedByRobots,
			megabytes: Number((bytes / 1e6).toFixed(1)),
			serverCpuSeconds: cpuBefore != null && cpuAfter != null ? Number((cpuAfter - cpuBefore).toFixed(1)) : null,
			wallSeconds: Number(((performance.now() - startedAt) / 1000).toFixed(1)),
			topPaths: top.map(([path, entry]) => ({ path, ...entry })),
		},
		null,
		1,
	),
);
