import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NameMatchKind, NameSourceId } from '#lib/name-check/report.ts';
import { clearLocalCache } from '#lib/server/cache/index.ts';
import { startDeadline } from '#lib/server/http/deadline.ts';
import { resetBreakers } from '#lib/server/resilience/index.ts';
import { checkName } from './check';
import { BREAKER, BULKHEAD, DAILY_QUOTA, FAN_OUT_BUDGET_MS, SOURCE_CEILING_MS } from './config';
import { NameSourceError } from './errors';
import {
	type LiveNameSource,
	type NameMatchDraft,
	type NameSource,
	type NameSourceContext,
	NO_CREDENTIALS,
} from './name-source';
import type { NameCheckQuery } from './query';
import { resetLocalQuota } from './quota';
import { EUIPO_DEFAULT_API_BASE, EUIPO_DEFAULT_TOKEN_URL, euipoSource } from './sources/euipo';
import { rdapSource } from './sources/rdap';
import { webSource } from './sources/web';

vi.mock('#lib/server/cache/client.ts', () => ({ redis: null }));
vi.mock('#lib/server/platform/after-response.ts', () => ({ deferAfterResponse: vi.fn() }));

afterEach(() => {
	clearLocalCache();
	resetBreakers();
	resetLocalQuota();
	vi.restoreAllMocks();
});

type Search = (query: NameCheckQuery, ctx: NameSourceContext) => Promise<NameMatchDraft[]>;

function source(
	id: NameSourceId,
	kind: NameMatchKind,
	search?: Search,
	extra: Partial<LiveNameSource> = {},
): NameSource {
	const manual = {
		id,
		kind,
		territories: ['de', 'eu', 'worldwide'] as const,
		manualUrl: () => `https://registry.example/${id}`,
	};
	if (!search) return manual;
	return { ...manual, search, searchInputs: (query) => [query.normalized.compact], ...extra };
}

function trademarkDraft(label: string, niceClasses: number[] = [9]): NameMatchDraft {
	return {
		sourceId: 'euipo',
		kind: 'trademark',
		label,
		aliases: [],
		jurisdiction: 'EM',
		externalId: label,
		url: null,
		status: 'REGISTERED',
		active: true,
		owner: null,
		niceClasses,
	};
}

function domainDraft(domain: string, registration: 'registered' | 'not_registered'): NameMatchDraft {
	return {
		sourceId: 'rdap',
		kind: 'domain',
		label: domain,
		aliases: [domain.split('.')[0] ?? domain],
		jurisdiction: null,
		externalId: domain,
		url: null,
		domain,
		registration,
		registrar: null,
		registeredAt: null,
	};
}

const query = { query: 'Velora', territory: 'de' as const, category: 'software' as const };
const fakeFetch: typeof fetch = () => Promise.reject(new Error('no network in tests'));
const options = () => ({ deadline: startDeadline(2_000), fetch: fakeFetch, resolveNs: async () => [] });

describe('checkName', () => {
	it('runs every source in scope and reports each one, manual ones included', async () => {
		const report = await checkName(query, {
			...options(),
			sources: [
				source('euipo', 'trademark', async () => [trademarkDraft('VELORA')]),
				source('dpma', 'trademark'),
				source('rdap', 'domain', async () => [domainDraft('velora.com', 'registered')]),
			],
		});

		expect(report.coverage.map((c) => [c.sourceId, c.status, c.matchCount])).toEqual([
			['euipo', 'complete', 1],
			['dpma', 'manual_only', 0],
			['rdap', 'complete', 1],
		]);
		expect(report.coverage.every((c) => c.manualUrl.startsWith('https://registry.example/'))).toBe(true);
		expect(report.query).toEqual({ raw: 'Velora', normalized: 'velora', territory: 'de', category: 'software' });
		expect(report.signal.level).toBe('strong');
	});

	it('turns a failing source into a coverage row instead of failing the check', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const report = await checkName(query, {
			...options(),
			sources: [
				source('gleif', 'company', async () => {
					throw new Error('boom');
				}),
				source('euipo', 'trademark', async () => [trademarkDraft('VELORA')]),
			],
		});
		expect(report.coverage.map((c) => c.status)).toEqual(['unavailable', 'complete']);
		expect(report.matches).toHaveLength(1);
	});

	it('maps each source error kind to its own coverage status', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const report = await checkName(query, {
			...options(),
			sources: [
				source('web', 'web', async () => {
					throw new NameSourceError('quota_exhausted', 'spent');
				}),
				source('gleif', 'company', async () => {
					throw new NameSourceError('rate_limited', 'slow down', 60);
				}),
				source('euipo', 'trademark', async () => [], { configured: () => false }),
			],
		});
		expect(report.coverage.map((c) => c.status)).toEqual(['quota_exhausted', 'unavailable', 'credentials_missing']);
	});

	it('times a slow source out inside the fan-out budget', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const report = await checkName(query, {
			deadline: startDeadline(150),
			fetch: fakeFetch,
			resolveNs: async () => [],
			sources: [
				source(
					'gleif',
					'company',
					(_query, ctx) =>
						new Promise((_, reject) => {
							ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason));
						}),
				),
				source('euipo', 'trademark', async () => [trademarkDraft('VELORA')]),
			],
		});
		expect(report.coverage.map((c) => c.status)).toEqual(['timed_out', 'complete']);
	});

	it('does not end a check with the budget of an identical one that asked first', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const search = vi.fn(async (_query: NameCheckQuery, ctx: NameSourceContext) => {
			await new Promise((resolve) => setTimeout(resolve, 60));
			ctx.signal.throwIfAborted();
			return [trademarkDraft('VELORA')];
		});
		const run = (budgetMs: number) =>
			checkName(query, {
				...options(),
				deadline: startDeadline(budgetMs),
				sources: [source('euipo', 'trademark', search)],
			});

		const [hurried, patient] = await Promise.all([run(20), run(2_000)]);

		expect(hurried.coverage[0]?.status).toBe('timed_out');
		expect(patient.coverage[0]?.status).toBe('complete');
		expect(search).toHaveBeenCalledTimes(1);
	});

	it('does not cache the domain rows of a search everyone stopped waiting for', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const answering = async () => Response.json({ status: ['active'] });
		const hanging = ((_url: string, init: RequestInit) =>
			new Promise((_, reject) => {
				if (init.signal?.aborted) reject(init.signal.reason);
				init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
			})) as unknown as typeof fetch;
		const run = (budgetMs: number, fetch: typeof globalThis.fetch) =>
			checkName(query, { ...options(), fetch, deadline: startDeadline(budgetMs), sources: [rdapSource] });

		expect((await run(20, hanging)).coverage[0]?.status).toBe('timed_out');
		await new Promise((resolve) => setTimeout(resolve, 20));
		const later = await run(2_000, answering as unknown as typeof fetch);

		expect(later.coverage[0]).toMatchObject({ status: 'complete', cached: false });
		expect(later.matches.find((match) => match.label === 'velora.com')).toMatchObject({ registration: 'registered' });
	});

	it('counts one failed upstream call once, however many identical checks waited for it', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let calls = 0;
		const search = async () => {
			calls++;
			await new Promise((resolve) => setTimeout(resolve, 5));
			if (calls === 1) throw new Error('one bad answer');
			return [trademarkDraft('VELORA')];
		};
		const run = () => checkName(query, { ...options(), sources: [source('euipo', 'trademark', search)] });

		const burst = await Promise.all(Array.from({ length: BREAKER.failureThreshold }, run));
		expect(burst.map((report) => report.coverage[0]?.status)).toEqual(burst.map(() => 'unavailable'));
		expect((await run()).coverage[0]?.status).toBe('complete');
		expect(calls).toBe(2);
	});

	it('serves the second identical check from cache, keeping the upstream retrievedAt', async () => {
		const search = vi.fn(async () => [trademarkDraft('VELORA')]);
		const clock = { now: new Date('2026-09-16T10:00:00Z') };
		const run = () =>
			checkName(query, { ...options(), now: () => clock.now, sources: [source('euipo', 'trademark', search)] });

		const first = await run();
		clock.now = new Date('2026-09-16T11:00:00Z');
		const second = await run();

		expect(search).toHaveBeenCalledTimes(1);
		expect(first.coverage[0]?.cached).toBe(false);
		expect(second.coverage[0]?.cached).toBe(true);
		expect(second.coverage[0]?.retrievedAt).toBe('2026-09-16T10:00:00.000Z');
		expect(second.matches[0]?.retrievedAt).toBe('2026-09-16T10:00:00.000Z');
		expect(second.generatedAt).toBe('2026-09-16T11:00:00.000Z');
	});

	it('does not cache a failure', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		let calls = 0;
		const search = async () => {
			calls++;
			if (calls === 1) throw new Error('first attempt fails');
			return [trademarkDraft('VELORA')];
		};
		const sources = [source('euipo', 'trademark', search)];
		expect((await checkName(query, { ...options(), sources })).coverage[0]?.status).toBe('unavailable');
		expect((await checkName(query, { ...options(), sources })).coverage[0]?.status).toBe('complete');
	});

	it('opens the breaker for a failing source whose cached answers are still served', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const search = vi.fn(async (asked: NameCheckQuery) => {
			if (asked.raw === 'Velora') return [trademarkDraft('VELORA')];
			throw new Error('down');
		});
		const run = async (name: string) =>
			(await checkName({ ...query, query: name }, { ...options(), sources: [source('euipo', 'trademark', search)] }))
				.coverage[0];

		await run('Velora');
		for (const name of ['Nordwind', 'Suedwind', 'Ostwind']) {
			expect((await run(name))?.status).toBe('unavailable');
			expect(await run('Velora')).toMatchObject({ status: 'complete', cached: true });
		}
		expect(search).toHaveBeenCalledTimes(1 + BREAKER.failureThreshold);

		const refused = await run('Westwind');
		expect(refused).toMatchObject({ status: 'unavailable', manualUrl: 'https://registry.example/euipo' });
		expect(search).toHaveBeenCalledTimes(1 + BREAKER.failureThreshold);
	});

	it('spends daily quota only on calls that reach the upstream, and answers quota_exhausted past the limit', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const search = vi.fn(async () => [] as NameMatchDraft[]);
		const run = async (name: string) =>
			(await checkName({ ...query, query: name }, { ...options(), sources: [source('web', 'web', search)] }))
				.coverage[0]?.status;
		const names = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);

		const burst = await Promise.all(names('burst', DAILY_QUOTA.web + 10).map(run));
		const admitted = BULKHEAD.maxConcurrent + BULKHEAD.maxQueued;
		expect(burst.filter((status) => status === 'complete')).toHaveLength(admitted);
		expect(burst.filter((status) => status === 'unavailable')).toHaveLength(DAILY_QUOTA.web + 10 - admitted);

		for (const name of names('later', DAILY_QUOTA.web - admitted)) expect(await run(name)).toBe('complete');
		expect(await run('onemore')).toBe('quota_exhausted');
		expect(search).toHaveBeenCalledTimes(DAILY_QUOTA.web);
	});

	it('keeps only matches above the floor, but every domain row', async () => {
		const report = await checkName(query, {
			...options(),
			sources: [
				source('euipo', 'trademark', async () => [trademarkDraft('VELORA'), trademarkDraft('ZANZIBAR')]),
				source('rdap', 'domain', async () => [domainDraft('velora.com', 'not_registered')]),
			],
		});
		expect(report.matches.map((m) => m.label)).toEqual(['VELORA', 'velora.com']);
		expect(report.matches[0]?.similarity).toEqual({ score: 100, basis: 'exact' });
		expect(report.coverage[0]?.matchCount).toBe(1);
	});

	it('consults only the sources that cover the territory', async () => {
		const search = vi.fn(async () => []);
		const report = await checkName(
			{ ...query, territory: 'eu' },
			{ ...options(), sources: [source('dpma', 'trademark', search, { territories: ['de'] })] },
		);
		expect(search).not.toHaveBeenCalled();
		expect(report.coverage).toEqual([]);
		expect(report.signal).toEqual({ level: 'none', reasons: [], manualReviewRecommended: false });
	});

	it('fires onSourceSettled once per source in scope', async () => {
		const settled: string[] = [];
		await checkName(query, {
			...options(),
			sources: [source('euipo', 'trademark', async () => []), source('dpma', 'trademark')],
			onSourceSettled: (outcome) => settled.push(outcome.coverage.sourceId),
		});
		expect(settled.sort()).toEqual(['dpma', 'euipo']);
	});

	it('never writes the submitted name to the log', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await checkName(query, {
			...options(),
			sources: [
				source('gleif', 'company', async () => {
					throw new Error('GET https://api.example/search?q=Velora failed');
				}),
			],
		});
		expect(error).toHaveBeenCalled();
		const logged = error.mock.calls.map((call) => call.join(' ')).join('\n');
		expect(logged).not.toContain('Velora');
		expect(logged).toContain('gleif');
	});

	describe('result cache key', () => {
		/** A real source's declaration with its upstream replaced by a counter. */
		function counting(real: LiveNameSource) {
			const search = vi.fn(async () => [] as NameMatchDraft[]);
			return { search, source: { ...real, search } };
		}
		const TAVILY = { ...NO_CREDENTIALS, tavilyApiKey: 'tvly-key' };

		it('keeps two spellings with one compact form apart where the search reads the spelling', async () => {
			const web = counting(webSource);
			const rdap = counting(rdapSource);
			const run = (name: string) =>
				checkName({ ...query, query: name }, { ...options(), credentials: TAVILY, sources: [web.source, rdap.source] });

			await run('Velo Raptor');
			await run('VeloRaptor');

			// Both are `veloraptor`: the domains are the same domains, the exact phrases are not.
			expect(web.search).toHaveBeenCalledTimes(2);
			expect(rdap.search).toHaveBeenCalledTimes(1);
		});

		it('shares an answer across territories only where the search ignores the territory', async () => {
			const web = counting(webSource);
			const rdap = counting(rdapSource);
			for (const territory of ['de', 'eu', 'worldwide'] as const) {
				await checkName(
					{ ...query, territory },
					{ ...options(), credentials: TAVILY, sources: [web.source, rdap.source] },
				);
			}
			// Tavily is told "germany" for `de` only; `eu` and `worldwide` send the same request.
			expect(web.search).toHaveBeenCalledTimes(2);
			expect(rdap.search).toHaveBeenCalledTimes(1);
		});

		it('stops serving sandbox answers once the EUIPO connection points at production', async () => {
			const euipo = counting(euipoSource);
			const sandbox = {
				clientId: 'sandbox-client',
				clientSecret: 'sandbox-secret',
				apiBase: 'https://api-sandbox.euipo.europa.eu/trademark-search',
				tokenUrl: 'https://auth-sandbox.euipo.europa.eu/oidc/accessToken',
			};
			const production = {
				clientId: 'production-client',
				clientSecret: 'production-secret',
				apiBase: EUIPO_DEFAULT_API_BASE,
				tokenUrl: EUIPO_DEFAULT_TOKEN_URL,
			};
			const run = (connection: typeof sandbox) =>
				checkName(query, {
					...options(),
					credentials: { ...NO_CREDENTIALS, euipo: connection },
					sources: [euipo.source],
				});

			await run(sandbox);
			await run(sandbox);
			expect(euipo.search).toHaveBeenCalledTimes(1);

			await run(production);
			expect(euipo.search).toHaveBeenCalledTimes(2);

			// A rotated secret is the same environment and the same register.
			await run({ ...production, clientSecret: 'rotated' });
			expect(euipo.search).toHaveBeenCalledTimes(2);
		});
	});
});

describe('checkName with every place at a source taken', () => {
	const PLACES = BULKHEAD.maxConcurrent + BULKHEAD.maxQueued;

	function answeringAfter(delayMs: number) {
		return vi.fn(
			(_query: NameCheckQuery, ctx: NameSourceContext) =>
				new Promise<NameMatchDraft[]>((resolve, reject) => {
					const answer = setTimeout(() => resolve([trademarkDraft('VELORA')]), delayMs);
					ctx.signal.addEventListener('abort', () => {
						clearTimeout(answer);
						reject(ctx.signal.reason);
					});
				}),
		);
	}

	function burst(search: Search, prefix: string, count: number, beside: NameSource[] = []) {
		return Array.from({ length: count }, async (_, i) => {
			const started = performance.now();
			const report = await checkName(
				{ ...query, query: `${prefix}${i}` },
				{
					...options(),
					deadline: startDeadline(FAN_OUT_BUDGET_MS),
					sources: [source('euipo', 'trademark', search), ...beside],
				},
			);
			return { statuses: report.coverage.map((row) => row.status), tookMs: performance.now() - started };
		});
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('keeps calling a slow source that answers inside its ceiling, after callers left it waiting', async () => {
		const slow = answeringAfter(SOURCE_CEILING_MS - 1_000);
		const crowd = burst(slow, 'crowd', PLACES);
		await vi.advanceTimersByTimeAsync(FAN_OUT_BUDGET_MS);
		const crowded = (await Promise.all(crowd)).map((check) => check.statuses[0]);
		expect(crowded.filter((status) => status === 'complete')).toHaveLength(BULKHEAD.maxConcurrent);
		expect(crowded.filter((status) => status === 'timed_out')).toHaveLength(BULKHEAD.maxQueued);

		const later = burst(slow, 'later', 1);
		await vi.advanceTimersByTimeAsync(FAN_OUT_BUDGET_MS);
		expect((await Promise.all(later))[0]?.statuses).toEqual(['complete']);
	});

	it('answers a crowd at a silent source inside the budget, stops calling it, and calls it again once it is back', async () => {
		const silent = answeringAfter(FAN_OUT_BUDGET_MS * 10);
		const beside = source('gleif', 'company', async () => []);
		const crowd = burst(silent, 'crowd', PLACES + 3, [beside]);
		await vi.advanceTimersByTimeAsync(FAN_OUT_BUDGET_MS);
		const checks = await Promise.all(crowd);

		expect(checks.filter((check) => check.statuses[0] === 'timed_out')).toHaveLength(PLACES);
		expect(checks.filter((check) => check.statuses[0] === 'unavailable')).toHaveLength(3);
		for (const check of checks) expect(check.tookMs).toBeLessThanOrEqual(FAN_OUT_BUDGET_MS);
		expect(silent.mock.calls.length).toBeLessThanOrEqual(PLACES);

		const healthy = answeringAfter(10);
		const refused = burst(healthy, 'refused', 1, [beside]);
		await vi.advanceTimersByTimeAsync(20);
		expect((await Promise.all(refused))[0]?.statuses).toEqual(['unavailable', 'complete']);
		expect(healthy).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(BREAKER.openForSeconds * 1_000);
		const recovered = burst(healthy, 'recovered', BULKHEAD.maxConcurrent, [beside]);
		await vi.advanceTimersByTimeAsync(20);
		for (const check of await Promise.all(recovered)) expect(check.statuses).toEqual(['complete', 'complete']);
	});
});
