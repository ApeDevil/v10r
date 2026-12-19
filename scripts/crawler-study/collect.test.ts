import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	collectFirewall,
	collectProbe,
	collectRequests,
	OLDEST_WINDOW_MS,
	parseJsonLines,
	parseOptions,
	pruneSamples,
	topValues,
} from './collect.ts';
import type { VercelRun, VercelRunner } from './vercel-runner.ts';

function scriptedRunner(answer: (args: string[]) => VercelRun): { run: VercelRunner; calls: string[][] } {
	const calls: string[][] = [];
	return {
		calls,
		run: async (args) => {
			calls.push(args);
			return answer(args);
		},
	};
}

const ok = (stdout: string): VercelRun => ({ exitCode: 0, stdout, stderr: '' });
const target = () => ({ out: mkdtempSync(join(tmpdir(), 'crawler-study-')), projectArgs: ['--project', 'v10r'] });
const NOW = new Date('2026-12-19T12:00:00Z');

describe('parseJsonLines', () => {
	it('separates request lines from the closing summary and its cursor', () => {
		const parsed = parseJsonLines(
			[
				'{"type":"request","request":{"requestPath":"/a"}}',
				'{"requestPath":"/b"}',
				'not json',
				'{"type":"summary","next":"c1"}',
			].join('\n'),
		);
		expect(parsed.records).toEqual([{ requestPath: '/a' }, { requestPath: '/b' }]);
		expect(parsed.next).toBe('c1');
		expect(parsed.unparsed).toBe(1);
	});
});

describe('collectRequests', () => {
	it('follows the cursor, folds per billing day and remembers where it stopped', async () => {
		const where = target();
		const { run, calls } = scriptedRunner((args) =>
			args.includes('--next')
				? ok(
						'{"timestamp":"2026-12-19T11:00:00Z","clientUserAgent":"GPTBot/1.2","requestPath":"/llms.txt","clientIp":"198.51.100.9"}\n{"type":"summary","next":null}',
					)
				: ok(
						'{"timestamp":"2026-12-19T10:30:00Z","clientUserAgent":"curl/8","requestPath":"/"}\n{"type":"summary","next":"page-2"}',
					),
		);
		expect(await collectRequests(run, where, NOW)).toBe(0);
		expect(calls).toHaveLength(2);
		expect(calls[0]).toEqual(
			expect.arrayContaining([
				'--since',
				'2026-12-19T10:58:00.000Z',
				'--until',
				'2026-12-19T11:58:00.000Z',
				'--project',
				'v10r',
			]),
		);
		const day = JSON.parse(readFileSync(join(where.out, 'requests', '2026-12-19.json'), 'utf8'));
		expect(day.requests).toBe(2);
		expect(day.by.caller).toEqual({ curl: 1, gptbot: 1 });
		const everything =
			readFileSync(join(where.out, 'requests', 'sample-2026-12-19.jsonl'), 'utf8') + JSON.stringify(day);
		expect(everything).not.toContain('198.51.100.9');
		expect(JSON.parse(readFileSync(join(where.out, 'requests', 'cursor.json'), 'utf8'))).toEqual({
			until: '2026-12-19T11:58:00.000Z',
		});

		await collectRequests(scriptedRunner(() => ok('{"type":"summary"}')).run, where, new Date('2026-12-19T13:00:00Z'));
		const second = readFileSync(join(where.out, 'requests', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
		expect(second[1]).toMatchObject({
			since: '2026-12-19T11:58:00.000Z',
			until: '2026-12-19T12:58:00.000Z',
			records: 0,
		});
	});

	it('records the gap when the last run is older than the records Vercel still holds', async () => {
		const where = target();
		mkdirSync(join(where.out, 'requests'), { recursive: true });
		writeFileSync(join(where.out, 'requests', 'cursor.json'), JSON.stringify({ until: '2026-12-17T00:00:00Z' }));
		await collectRequests(scriptedRunner(() => ok('{"type":"summary"}')).run, where, NOW);
		const [entry] = readFileSync(join(where.out, 'requests', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line));
		expect(entry.gapBefore.from).toBe('2026-12-17T00:00:00.000Z');
		expect(Date.parse(entry.until) - Date.parse(entry.since)).toBe(OLDEST_WINDOW_MS);
	});

	it('keeps the cursor and writes no day on a failed read, so the next run retries the window', async () => {
		const where = target();
		const failed = scriptedRunner(() => ({ exitCode: 1, stdout: '', stderr: 'Error: 402 from 203.0.113.5' }));
		expect(await collectRequests(failed.run, where, NOW)).toBe(1);
		expect(existsSync(join(where.out, 'requests', 'cursor.json'))).toBe(false);
		const failure = readFileSync(join(where.out, 'requests', 'failures.jsonl'), 'utf8');
		expect(failure).toContain('402');
		expect(failure).not.toContain('203.0.113.5');
	});
});

describe('collectFirewall', () => {
	const list = {
		topLists: {
			asn: [{ value: 'AS16509 AMAZON-02', count: 900 }],
			ja4: [{ value: 't13d1516h2_aaa', count: 800 }],
			ip: [{ value: '198.51.100.7', count: 700 }],
		},
	};

	it('stores the top lists without addresses and inspects the busiest networks and fingerprints', async () => {
		const where = target();
		const { run, calls } = scriptedRunner((args) => ok(JSON.stringify(args[2] === 'list' ? list : { breakdown: [] })));
		expect(await collectFirewall(run, where, NOW)).toBe(0);
		const stored = readFileSync(join(where.out, 'firewall', '2026-12-19.json'), 'utf8');
		expect(stored).not.toContain('198.51.100.7');
		expect(
			calls
				.filter((args) => args[2] === 'inspect')
				.map((args) => [args[3], args[4], args[args.indexOf('--group-by') + 1]]),
		).toEqual([
			['asn', 'AS16509 AMAZON-02', 'path'],
			['asn', 'AS16509 AMAZON-02', 'user-agent'],
			['ja4', 't13d1516h2_aaa', 'user-agent'],
			['ja4', 't13d1516h2_aaa', 'path'],
		]);
	});

	it('fails when the plan refuses the traffic view, and keeps the refusal', async () => {
		const where = target();
		const { run } = scriptedRunner(() => ({ exitCode: 1, stdout: '', stderr: 'Error: requires Observability Plus' }));
		expect(await collectFirewall(run, where, NOW)).toBe(1);
		expect(readFileSync(join(where.out, 'firewall', '2026-12-19.json'), 'utf8')).toContain('Observability Plus');
	});
});

describe('topValues', () => {
	it('finds rows under a key named for the dimension', () => {
		expect(
			topValues({ top: { userAgents: [{ name: 'a' }], asns: [{ value: 'AS1' }, { value: 'AS2' }] } }, 'asn', 5),
		).toEqual(['AS1', 'AS2']);
	});
});

describe('collectProbe', () => {
	it('tries every read once and stores what each answered', async () => {
		const where = target();
		const { run, calls } = scriptedRunner(() => ok('{"from":"203.0.113.1"}'));
		expect(await collectProbe(run, where, NOW)).toBe(0);
		expect(calls.length).toBe(9);
		expect(calls.every((args) => args.includes('--project'))).toBe(true);
		const [file] = readdirSync(join(where.out, 'probe'));
		expect(readFileSync(join(where.out, 'probe', file), 'utf8')).not.toContain('203.0.113.1');
	});
});

describe('parseOptions', () => {
	it('passes project and scope through and rejects unknown flags', () => {
		expect(parseOptions(['requests', '--out', '/tmp/x', '--scope', 'team'])).toEqual({
			command: 'requests',
			target: { out: '/tmp/x', projectArgs: ['--scope', 'team'] },
		});
		expect(() => parseOptions(['requests', '--token', 'x'])).toThrow('unknown option');
	});
});

describe('pruneSamples', () => {
	it('removes request samples older than the retention and keeps the day folds', () => {
		const dir = target().out;
		for (const name of ['sample-2026-09-19.jsonl', 'sample-2026-09-20.jsonl', '2026-09-01.json'])
			writeFileSync(join(dir, name), '');
		expect(pruneSamples(dir, NOW)).toEqual(['sample-2026-09-19.jsonl']);
		expect(readdirSync(dir).sort()).toEqual(['2026-09-01.json', 'sample-2026-09-20.jsonl']);
	});
});
