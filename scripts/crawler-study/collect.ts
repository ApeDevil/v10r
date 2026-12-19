/**
 * Crawler study collector: reads what Vercel already records about v10r.dev's callers and keeps it
 * on this machine, without a function run, a database call or a firewall change.
 *
 *   bun run crawler:collect probe       # once: which reads work on this plan, and how far back
 *   bun run crawler:collect requests    # hourly: CDN request records since the last run, folded per billing day
 *   bun run crawler:collect firewall    # daily after 08:00 UTC: firewall traffic top lists of the past 24 h
 *
 * Options: --out <dir> (default .crawler-study), --project <name-or-id>, --scope <team>.
 * Needs VERCEL_TOKEN; the project comes from --project or VERCEL_ORG_ID + VERCEL_PROJECT_ID.
 * Client addresses never reach a file. Study plan: https://claude.ai/artifact/NmptUN2s4E3k1kswJEttqJ
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scrubAddresses, scrubAddressText, scrubOutput } from './address-scrub.ts';
import { emptyFold, foldRequests, mergeFolds, type RequestDayFold, type RequestReading } from './request-fold.ts';
import { spawnVercel, type VercelRun, type VercelRunner } from './vercel-runner.ts';

export const REQUEST_PAGE_LIMIT = 10_000;
export const REQUEST_PAGE_CEILING = 200;
export const FIRST_WINDOW_MS = 3_600_000;
export const OLDEST_WINDOW_MS = 23 * 3_600_000;
export const SETTLE_MS = 120_000;
export const FIREWALL_TOP_LIMIT = 50;
export const INSPECTED_PER_DIMENSION = 5;
export const SAMPLE_RETENTION_DAYS = 90;

const FIREWALL_DIMENSIONS = [
	'ja4',
	'asn',
	'user-agent',
	'path',
	'bot',
	'unknown-bot',
	'country',
	'action',
	'rule',
	'host',
];

export interface CollectTarget {
	out: string;
	projectArgs: string[];
}

export interface CommandFailure {
	args: string[];
	exitCode: number;
	stderr: string;
}

function failureOf(args: string[], run: VercelRun): CommandFailure {
	return { args, exitCode: run.exitCode, stderr: scrubAddressText(run.stderr).slice(0, 2_000) };
}

function writeJson(path: string, value: unknown): void {
	mkdirSync(join(path, '..'), { recursive: true });
	writeFileSync(path, `${JSON.stringify(value, null, '\t')}\n`);
}

function readJson<T>(path: string): T | null {
	return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

export function parseJsonLines(stdout: string): {
	records: Record<string, unknown>[];
	next: string | null;
	unparsed: number;
} {
	const records: Record<string, unknown>[] = [];
	let next: string | null = null;
	let unparsed = 0;
	for (const line of stdout.split('\n')) {
		const text = line.trim();
		if (text === '') continue;
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch {
			unparsed += 1;
			continue;
		}
		if (value === null || typeof value !== 'object' || Array.isArray(value)) {
			unparsed += 1;
			continue;
		}
		const entry = value as Record<string, unknown>;
		if (entry.type === 'summary') {
			const cursor = entry.next ?? entry.nextCursor ?? (entry.pagination as Record<string, unknown> | undefined)?.next;
			next = typeof cursor === 'string' && cursor !== '' ? cursor : null;
			continue;
		}
		const payload = entry.request ?? entry.record ?? entry.data;
		records.push(payload !== null && typeof payload === 'object' ? (payload as Record<string, unknown>) : entry);
	}
	return { records, next, unparsed };
}

function parseJson(stdout: string): unknown {
	try {
		return JSON.parse(stdout);
	} catch {
		return null;
	}
}

export async function collectProbe(run: VercelRunner, target: CollectTarget, now: Date): Promise<number> {
	const reads: Record<string, string[]> = {
		'requests-latest': ['logs', 'requests', '--json', '--limit', '20', '--since', '30m'],
		'requests-1d-ago': ['logs', 'requests', '--json', '--limit', '5', '--since', '25h', '--until', '24h'],
		'requests-3d-ago': ['logs', 'requests', '--json', '--limit', '5', '--since', '73h', '--until', '72h'],
		'requests-7d-ago': ['logs', 'requests', '--json', '--limit', '5', '--since', '169h', '--until', '168h'],
		'requests-30d-ago': ['logs', 'requests', '--json', '--limit', '5', '--since', '721h', '--until', '720h'],
		'firewall-24h': [
			'firewall',
			'traffic',
			'list',
			'--json',
			'--limit',
			'5',
			'--dimension',
			FIREWALL_DIMENSIONS.join(','),
		],
		'firewall-7d-ago': ['firewall', 'traffic', 'list', '--json', '--limit', '3', '--since', '7d', '--until', '6d'],
		'firewall-30d-ago': ['firewall', 'traffic', 'list', '--json', '--limit', '3', '--since', '30d', '--until', '29d'],
		'bot-management': ['firewall', 'bot-management', '--json'],
	};
	const results: Record<string, unknown> = {};
	for (const [name, args] of Object.entries(reads)) {
		const result = await run([...args, ...target.projectArgs]);
		results[name] = {
			args,
			exitCode: result.exitCode,
			stdout: scrubOutput(result.stdout).slice(0, 20_000),
			stderr: scrubAddressText(result.stderr).slice(0, 2_000),
		};
	}
	writeJson(join(target.out, 'probe', `${now.toISOString().replace(/[:.]/g, '-')}.json`), {
		readAt: now.toISOString(),
		results,
	});
	return 0;
}

export function pruneSamples(dir: string, now: Date): string[] {
	const oldestKept = new Date(now.getTime() - SAMPLE_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10);
	const removed = readdirSync(dir).filter((name) => {
		const day = /^sample-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name)?.[1];
		return day !== undefined && day < oldestKept;
	});
	for (const name of removed) rmSync(join(dir, name));
	return removed;
}

interface RequestCursor {
	until: string;
}

export async function collectRequests(run: VercelRunner, target: CollectTarget, now: Date): Promise<number> {
	const dir = join(target.out, 'requests');
	const cursorPath = join(dir, 'cursor.json');
	const until = new Date(Math.floor((now.getTime() - SETTLE_MS) / 1000) * 1000);
	const previous = readJson<RequestCursor>(cursorPath);
	const oldest = new Date(until.getTime() - OLDEST_WINDOW_MS);
	const wanted = previous ? new Date(previous.until) : new Date(until.getTime() - FIRST_WINDOW_MS);
	const since = wanted < oldest ? oldest : wanted;
	if (since >= until) return 0;
	mkdirSync(dir, { recursive: true });

	const firstArgs = [
		'logs',
		'requests',
		'--json',
		'--environment',
		'production',
		'--limit',
		String(REQUEST_PAGE_LIMIT),
		'--since',
		since.toISOString(),
		'--until',
		until.toISOString(),
	];
	const folds = new Map<string, RequestDayFold>();
	const sample: RequestReading[] = [];
	let records = 0;
	let unparsed = 0;
	let pages = 0;
	let next: string | null = null;
	do {
		const args =
			next === null ? firstArgs : ['logs', 'requests', '--json', '--limit', String(REQUEST_PAGE_LIMIT), '--next', next];
		const result = await run([...args, ...target.projectArgs]);
		if (result.exitCode !== 0) {
			appendFileSync(
				join(dir, 'failures.jsonl'),
				`${JSON.stringify({ at: now.toISOString(), ...failureOf(args, result) })}\n`,
			);
			return 1;
		}
		const page = parseJsonLines(result.stdout);
		const folded = foldRequests(page.records, until);
		for (const [day, fold] of folded.folds) folds.set(day, mergeFolds(folds.get(day) ?? emptyFold(day), fold));
		sample.push(...folded.sample);
		records += page.records.length;
		unparsed += page.unparsed;
		next = page.next;
		pages += 1;
	} while (next !== null && pages < REQUEST_PAGE_CEILING);

	for (const [day, fold] of folds) {
		const path = join(dir, `${day}.json`);
		const stored = readJson<RequestDayFold>(path) ?? emptyFold(day);
		writeJson(path, mergeFolds(stored, fold));
	}
	for (const reading of sample)
		appendFileSync(join(dir, `sample-${reading.billingDay}.jsonl`), `${JSON.stringify(reading)}\n`);
	appendFileSync(
		join(dir, 'runs.jsonl'),
		`${JSON.stringify({
			at: now.toISOString(),
			since: since.toISOString(),
			until: until.toISOString(),
			gapBefore: wanted < oldest ? { from: wanted.toISOString(), to: oldest.toISOString() } : null,
			records,
			pages,
			truncated: next !== null,
			unparsed,
		})}\n`,
	);
	writeJson(cursorPath, { until: until.toISOString() } satisfies RequestCursor);
	pruneSamples(dir, now);
	return 0;
}

export function topValues(list: unknown, dimension: string, count: number): string[] {
	const found: string[] = [];
	const visit = (node: unknown, key: string): void => {
		if (found.length >= count || node === null || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			if (
				key
					.toLowerCase()
					.replace(/[^a-z0-9]/g, '')
					.includes(dimension.replace(/[^a-z0-9]/g, ''))
			) {
				for (const row of node) {
					if (found.length >= count || row === null || typeof row !== 'object') continue;
					const entry = row as Record<string, unknown>;
					const value = [entry.value, entry.key, entry.name, entry.label, entry[dimension]].find(
						(v) => typeof v === 'string' && v !== '',
					);
					if (typeof value === 'string' && !found.includes(value)) found.push(value);
				}
				return;
			}
			for (const item of node) visit(item, key);
			return;
		}
		for (const [inner, value] of Object.entries(node)) visit(value, inner);
	};
	visit(list, '');
	return found;
}

export async function collectFirewall(run: VercelRunner, target: CollectTarget, now: Date): Promise<number> {
	const failures: CommandFailure[] = [];
	const read = async (args: string[]): Promise<unknown> => {
		const result = await run([...args, ...target.projectArgs]);
		if (result.exitCode !== 0) {
			failures.push(failureOf(args, result));
			return null;
		}
		return scrubAddresses(parseJson(result.stdout) ?? { unparsed: scrubAddressText(result.stdout).slice(0, 20_000) });
	};

	const listArgs = ['firewall', 'traffic', 'list', '--json', '--since', '24h', '--limit', String(FIREWALL_TOP_LIMIT)];
	for (const dimension of FIREWALL_DIMENSIONS) listArgs.push('--dimension', dimension);
	const list = await read(listArgs);
	const botManagement = await read(['firewall', 'bot-management', '--json']);

	const inspections: { dimension: string; value: string; groupBy: string; result: unknown }[] = [];
	const plan: [string, string[]][] = [
		['asn', ['path', 'user-agent']],
		['ja4', ['user-agent', 'path']],
	];
	for (const [dimension, groupings] of plan) {
		for (const value of topValues(list, dimension, INSPECTED_PER_DIMENSION)) {
			for (const groupBy of groupings) {
				const result = await read([
					'firewall',
					'traffic',
					'inspect',
					dimension,
					value,
					'--json',
					'--since',
					'24h',
					'--group-by',
					groupBy,
					'--limit',
					'20',
				]);
				inspections.push({ dimension, value, groupBy, result });
			}
		}
	}

	writeJson(join(target.out, 'firewall', `${now.toISOString().slice(0, 10)}.json`), {
		readAt: now.toISOString(),
		window: '24h',
		list,
		botManagement,
		inspections,
		failures,
	});
	return list === null ? 1 : 0;
}

export function parseOptions(argv: string[]): { command: string | undefined; target: CollectTarget } {
	const [command, ...rest] = argv;
	let out = '.crawler-study';
	const projectArgs: string[] = [];
	for (let index = 0; index < rest.length; index += 2) {
		const [flag, value] = [rest[index], rest[index + 1]];
		if (value === undefined) throw new Error(`${flag} needs a value`);
		if (flag === '--out') out = value;
		else if (flag === '--project' || flag === '--scope') projectArgs.push(flag, value);
		else throw new Error(`unknown option ${flag}`);
	}
	return { command, target: { out, projectArgs } };
}

const COMMANDS: Record<string, (run: VercelRunner, target: CollectTarget, now: Date) => Promise<number>> = {
	probe: collectProbe,
	requests: collectRequests,
	firewall: collectFirewall,
};

if (import.meta.main) {
	const { command, target } = parseOptions(process.argv.slice(2));
	const collect = command ? COMMANDS[command] : undefined;
	if (!collect) {
		console.error(
			'usage: bun run crawler:collect <probe|requests|firewall> [--out dir] [--project name] [--scope team]',
		);
		process.exit(2);
	}
	process.exit(await collect(spawnVercel(), target, new Date()));
}
