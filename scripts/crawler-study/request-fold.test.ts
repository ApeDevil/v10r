import { describe, expect, it } from 'vitest';
import {
	addressFamilyOf,
	billingDayOf,
	callerOf,
	emptyFold,
	foldRequests,
	KEY_LIMIT,
	mergeFolds,
	OVERFLOW_KEY,
	SAMPLE_EVERY,
} from './request-fold.ts';

const CHROME =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

describe('billingDayOf', () => {
	it('starts the day at 08:00 UTC like the billing records', () => {
		expect(billingDayOf(new Date('2026-12-19T07:59:59Z'))).toBe('2026-12-18');
		expect(billingDayOf(new Date('2026-12-19T08:00:00Z'))).toBe('2026-12-19');
	});
});

describe('callerOf', () => {
	it('names declared crawlers by their family', () => {
		expect(
			callerOf(
				'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
			),
		).toEqual({ caller: 'gptbot', category: 'ai_training' });
		expect(callerOf('curl/8.5.0')).toEqual({ caller: 'curl', category: 'tool' });
	});

	it('keeps a browser-looking agent apart from a verified identity', () => {
		expect(callerOf(CHROME)).toEqual({ caller: 'browser-shaped', category: 'browser-shaped' });
		expect(callerOf(null)).toEqual({ caller: 'no-agent', category: 'unclassified' });
	});
});

describe('addressFamilyOf', () => {
	it('keeps parameter names and drops their values', () => {
		expect(
			addressFamilyOf('/[[locale=locale]]/(public)/ontology/[id]', '/de/ontology/x?from=strata&cond=a%3Ab&cond=c'),
		).toBe('/[[locale=locale]]/(public)/ontology/[id]?cond&from');
		expect(addressFamilyOf(null, '/robots.txt')).toBe('/robots.txt');
	});
});

describe('foldRequests', () => {
	const records = [
		{
			timestamp: Date.parse('2026-12-19T09:00:00Z'),
			clientUserAgent: CHROME,
			requestPath: '/ontology/a?cond=x',
			route: '/ontology/[id]',
			pathType: 'func',
			cacheResult: 'MISS',
			httpStatus: 200,
			clientIpCountry: 'BR',
			edgeNetworkRegion: 'gru1',
			requestMethod: 'GET',
		},
		{
			timestamp: '2026-12-19T07:00:00Z',
			clientUserAgent: 'ClaudeBot/1.0',
			requestPath: '/llms.txt',
			pathType: 'static',
			cacheResult: 'HIT',
			httpStatus: 200,
		},
	];

	it('folds each record into its billing day and counts fields it could not read', () => {
		const { folds, sample } = foldRequests(records, new Date('2026-12-19T10:00:00Z'));
		const today = folds.get('2026-12-19');
		const yesterday = folds.get('2026-12-18');
		expect(today?.requests).toBe(1);
		expect(today?.by.caller).toEqual({ 'browser-shaped': 1 });
		expect(today?.by.browserShapedAgent).toEqual({ [CHROME]: 1 });
		expect(today?.combinations).toEqual({ 'browser-shaped | /ontology/[id]?cond | func | MISS | 2xx': 1 });
		expect(yesterday?.by.caller).toEqual({ claudebot: 1 });
		expect(yesterday?.missingFields).toMatchObject({ route: 1, country: 1, edge: 1, method: 1 });
		expect(sample).toHaveLength(1);
	});

	it('samples one record in SAMPLE_EVERY', () => {
		const many = Array.from({ length: SAMPLE_EVERY * 2 }, () => records[1]);
		expect(foldRequests(many, new Date()).sample).toHaveLength(2);
	});

	it('bounds every table, so scanner paths cannot grow a file without limit', () => {
		const scans = Array.from({ length: KEY_LIMIT + 10 }, (_, index) => ({
			timestamp: '2026-12-19T09:00:00Z',
			clientUserAgent: 'zgrab/0.x',
			requestPath: `/probe-${index}`,
		}));
		const fold = foldRequests(scans, new Date()).folds.get('2026-12-19');
		expect(Object.keys(fold?.by.addressFamily ?? {})).toHaveLength(KEY_LIMIT + 1);
		expect(fold?.by.addressFamily[OVERFLOW_KEY]).toBe(10);
	});
});

describe('mergeFolds', () => {
	it('adds counts of a later run to the stored day', () => {
		const stored =
			foldRequests([{ timestamp: '2026-12-19T09:00:00Z', clientUserAgent: 'curl/8' }], new Date()).folds.get(
				'2026-12-19',
			) ?? emptyFold('x');
		const later =
			foldRequests([{ timestamp: '2026-12-19T10:00:00Z', clientUserAgent: 'curl/8' }], new Date()).folds.get(
				'2026-12-19',
			) ?? emptyFold('x');
		const merged = mergeFolds(stored, later);
		expect(merged.requests).toBe(2);
		expect(merged.by.caller).toEqual({ curl: 2 });
		expect(merged.missingFields.path).toBe(2);
	});
});
