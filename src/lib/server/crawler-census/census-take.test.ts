import { describe, expect, it } from 'vitest';
import { startDeadline } from '#lib/server/http/deadline.ts';
import { CENSUS_HOURS, censusWindow, type InsightsRead, MAX_CALLS, TOP_LISTS, takeCrawlerCensus } from './census-take';

const NOW = new Date('2027-01-10T04:50:12Z');
const SCOPE = { ownerId: 'team_test', projectId: 'prj_test' };
const BOT = 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)';
const BROWSER =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface Call {
	path: string;
	body: Record<string, unknown>;
}

function platform(options: { metrics?: number; events?: number; hourTotal?: number } = {}) {
	const calls: Call[] = [];
	const read: InsightsRead = async (path, body) => {
		const request = body as Record<string, unknown>;
		calls.push({ path, body: request });
		if (path === '/metrics/v1') {
			if (options.metrics) return { status: options.metrics, body: null };
			if (request.bucketSeconds) {
				const start = Date.parse((request.timeRange as { start: string }).start);
				const series = Array.from({ length: CENSUS_HOURS }, (_, index) => ({
					timestamp: new Date(start + index * 3_600_000).toISOString(),
					values: { value: options.hourTotal ?? 10 },
				}));
				return { status: 200, body: { summary: [], series } };
			}
			const [field] = request.groupBy as string[];
			return {
				status: 200,
				body: {
					summary: [
						{ dimensions: { [field as string]: 'small' }, values: { value: 2 } },
						{ dimensions: { [field as string]: 'from 203.0.113.9' }, values: { value: 7 } },
					],
				},
			};
		}
		if (options.events) return { status: options.events, body: null };
		return {
			status: 200,
			body: {
				events: [
					{ clientUserAgent: BOT, requestPath: '/docs/a.md', route: null, pathType: 'static', httpStatus: 200 },
					{
						clientUserAgent: BROWSER,
						requestPath: '/ontology/x?cond=a&cond=b&from=y',
						pathType: 'func',
						httpStatus: 200,
					},
				],
				pagination: { hasMore: true },
			},
		};
	};
	return { calls, read };
}

describe('censusWindow', () => {
	it('closes on the last full hour and labels the day the window starts on', () => {
		const window = censusWindow(NOW);
		expect(window.end.toISOString()).toBe('2027-01-10T04:00:00.000Z');
		expect(window.start.toISOString()).toBe('2027-01-09T04:00:00.000Z');
		expect(window.day).toBe('2027-01-09');
	});
});

describe('takeCrawlerCensus', () => {
	it('reads hourly totals, the top lists and one page per hour inside the call ceiling', async () => {
		const { calls, read } = platform();
		const taking = await takeCrawlerCensus(read, SCOPE, NOW);
		expect(calls.length).toBe(1 + TOP_LISTS.length + CENSUS_HOURS);
		expect(calls.length).toBeLessThanOrEqual(MAX_CALLS);
		expect(taking.requests).toBe(10 * CENSUS_HOURS);
		expect(taking.health.failures).toEqual([]);
		expect(Object.values(taking.health.sources).every((state) => state === 'read')).toBe(true);
	});

	it('weights each sampled hour up to its total', async () => {
		const { read } = platform({ hourTotal: 100 });
		const taking = await takeCrawlerCensus(read, SCOPE, NOW);
		expect(taking.fold.weighted).toBe(true);
		expect(taking.fold.records).toBe(2 * CENSUS_HOURS);
		expect(taking.fold.by.caller).toEqual({ gptbot: 50 * CENSUS_HOURS, 'browser-shaped': 50 * CENSUS_HOURS });
		expect(taking.fold.by.addressFamily?.['/ontology/x?cond&from']).toBe(50 * CENSUS_HOURS);
	});

	it('never stores an address, in a top list or a path', async () => {
		const { read } = platform();
		const taking = await takeCrawlerCensus(read, SCOPE, NOW);
		expect(JSON.stringify(taking)).not.toMatch(/203\.0\.113\.9/);
		expect(taking.topLists.path?.[0]).toEqual({ value: 'from [address]', total: 7 });
	});

	it('asks for no address field', async () => {
		const { calls, read } = platform();
		await takeCrawlerCensus(read, SCOPE, NOW);
		const asked = JSON.stringify(calls.map((call) => [call.body.select, call.body.groupBy]));
		expect(asked).not.toMatch(/clientIp"|clientIp\b(?!Country)/);
	});

	it('stops asking a refusing source after its first refusal', async () => {
		const { calls, read } = platform({ metrics: 402, events: 403 });
		const taking = await takeCrawlerCensus(read, SCOPE, NOW);
		expect(calls.length).toBeLessThan(1 + CENSUS_HOURS);
		expect(taking.requests).toBeNull();
		expect(taking.health.sources.hourlyTotals).toBe('refused');
		expect(taking.health.sources.requestRecords).toBe('refused');
		expect(taking.fold.weighted).toBe(false);
	});

	it('skips what the budget no longer covers instead of overrunning it', async () => {
		const { calls, read } = platform();
		const taking = await takeCrawlerCensus(read, SCOPE, NOW, startDeadline(0));
		expect(calls.length).toBe(0);
		expect(taking.health.sources.hourlyTotals).toBe('skipped');
	});
});
