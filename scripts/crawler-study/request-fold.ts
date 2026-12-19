import { isBot } from '#lib/analytics/collect-policy.ts';
import { classifyBot } from '#lib/server/analytics/bot-classify.ts';
import { scrubAddressText } from './address-scrub.ts';

export const BILLING_DAY_START_HOUR_UTC = 8;
export const KEY_LIMIT = 5_000;
export const SAMPLE_EVERY = 50;
export const OVERFLOW_KEY = '(overflow)';
export const MISSING_VALUE = '(missing)';

const FIELD_CANDIDATES = {
	time: ['timestamp', 'time', 'requestTime', 'date'],
	userAgent: ['clientUserAgent', 'userAgent', 'requestUserAgent'],
	path: ['requestPath', 'path', 'url'],
	route: ['route'],
	delivery: ['pathType', 'source'],
	cache: ['cacheResult', 'vercelCache', 'cache'],
	status: ['httpStatus', 'statusCode', 'status'],
	country: ['clientIpCountry', 'country'],
	edge: ['edgeNetworkRegion', 'region'],
	method: ['requestMethod', 'method'],
	firewall: ['wafAction'],
} as const;

export type RequestField = keyof typeof FIELD_CANDIDATES;

const DIMENSIONS = [
	'caller',
	'category',
	'addressFamily',
	'delivery',
	'cache',
	'statusClass',
	'country',
	'edge',
	'method',
	'firewall',
	'browserShapedAgent',
] as const;

export type FoldDimension = (typeof DIMENSIONS)[number];

export interface RequestDayFold {
	billingDay: string;
	requests: number;
	by: Record<FoldDimension, Record<string, number>>;
	combinations: Record<string, number>;
	missingFields: Partial<Record<RequestField, number>>;
}

export interface RequestReading {
	billingDay: string;
	time: string | null;
	caller: string;
	category: string;
	addressFamily: string;
	delivery: string;
	cache: string;
	statusClass: string;
	country: string;
	edge: string;
	method: string;
	firewall: string;
	userAgent: string;
	path: string;
}

function readField(record: Record<string, unknown>, field: RequestField): string | null {
	for (const name of FIELD_CANDIDATES[field]) {
		const value = record[name];
		if (typeof value === 'string' && value !== '') return value;
		if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	}
	return null;
}

export function billingDayOf(time: Date): string {
	return new Date(time.getTime() - BILLING_DAY_START_HOUR_UTC * 3_600_000).toISOString().slice(0, 10);
}

function parseTime(raw: string | null): Date | null {
	if (raw === null) return null;
	const numeric = Number(raw);
	const time = Number.isFinite(numeric) ? new Date(numeric < 1e12 ? numeric * 1000 : numeric) : new Date(raw);
	return Number.isNaN(time.getTime()) ? null : time;
}

export function callerOf(userAgent: string | null): { caller: string; category: string } {
	if (userAgent === null) return { caller: 'no-agent', category: 'unclassified' };
	if (isBot(userAgent) || !/^mozilla\//i.test(userAgent)) {
		const identity = classifyBot(userAgent);
		return { caller: identity.family, category: identity.category };
	}
	const identity = classifyBot(userAgent);
	if (identity.family !== 'other') return { caller: identity.family, category: identity.category };
	return { caller: 'browser-shaped', category: 'browser-shaped' };
}

export function addressFamilyOf(route: string | null, path: string | null): string {
	const [bare, query] = (path ?? '').split('?', 2);
	const base = route ?? (bare || MISSING_VALUE);
	if (!query) return base;
	const names = [...new Set([...new URLSearchParams(query).keys()])].sort();
	return names.length === 0 ? base : `${base}?${names.join('&')}`;
}

function statusClassOf(status: string | null): string {
	if (status === null) return MISSING_VALUE;
	const code = Number(status);
	return Number.isInteger(code) && code >= 100 && code < 600 ? `${Math.floor(code / 100)}xx` : 'other';
}

export function readRequest(
	record: Record<string, unknown>,
	fallbackTime: Date,
	missing: Partial<Record<RequestField, number>>,
): RequestReading {
	const read = (field: RequestField): string | null => {
		const value = readField(record, field);
		if (value === null) missing[field] = (missing[field] ?? 0) + 1;
		return value;
	};
	const time = parseTime(read('time'));
	const userAgent = read('userAgent');
	const path = read('path');
	const { caller, category } = callerOf(userAgent);
	return {
		billingDay: billingDayOf(time ?? fallbackTime),
		time: time?.toISOString() ?? null,
		caller,
		category,
		addressFamily: addressFamilyOf(read('route'), path),
		delivery: read('delivery') ?? MISSING_VALUE,
		cache: read('cache') ?? MISSING_VALUE,
		statusClass: statusClassOf(read('status')),
		country: read('country') ?? MISSING_VALUE,
		edge: read('edge') ?? MISSING_VALUE,
		method: read('method') ?? MISSING_VALUE,
		firewall: read('firewall') ?? MISSING_VALUE,
		userAgent: (userAgent ?? '').slice(0, 300),
		path: scrubAddressText((path ?? '').slice(0, 500)),
	};
}

export function emptyFold(billingDay: string): RequestDayFold {
	return {
		billingDay,
		requests: 0,
		by: Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, {}])) as RequestDayFold['by'],
		combinations: {},
		missingFields: {},
	};
}

function addCount(table: Record<string, number>, key: string, count: number): void {
	const bucket = key in table || Object.keys(table).length < KEY_LIMIT ? key : OVERFLOW_KEY;
	table[bucket] = (table[bucket] ?? 0) + count;
}

function countInto(table: Record<string, number>, key: string): void {
	addCount(table, key, 1);
}

export function foldReading(fold: RequestDayFold, reading: RequestReading): void {
	fold.requests += 1;
	for (const dimension of DIMENSIONS) {
		if (dimension === 'browserShapedAgent') {
			if (reading.caller === 'browser-shaped') countInto(fold.by.browserShapedAgent, reading.userAgent);
			continue;
		}
		countInto(fold.by[dimension], reading[dimension]);
	}
	countInto(
		fold.combinations,
		[reading.caller, reading.addressFamily, reading.delivery, reading.cache, reading.statusClass].join(' | '),
	);
}

export function mergeFolds(into: RequestDayFold, from: RequestDayFold): RequestDayFold {
	into.requests += from.requests;
	for (const dimension of DIMENSIONS) {
		for (const [key, count] of Object.entries(from.by[dimension] ?? {})) addCount(into.by[dimension], key, count);
	}
	for (const [key, count] of Object.entries(from.combinations)) addCount(into.combinations, key, count);
	for (const [field, count] of Object.entries(from.missingFields) as [RequestField, number][]) {
		into.missingFields[field] = (into.missingFields[field] ?? 0) + count;
	}
	return into;
}

export function foldRequests(
	records: Iterable<Record<string, unknown>>,
	fallbackTime: Date,
): { folds: Map<string, RequestDayFold>; sample: RequestReading[] } {
	const folds = new Map<string, RequestDayFold>();
	const sample: RequestReading[] = [];
	let index = 0;
	for (const record of records) {
		const missing: Partial<Record<RequestField, number>> = {};
		const reading = readRequest(record, fallbackTime, missing);
		const fold = folds.get(reading.billingDay) ?? emptyFold(reading.billingDay);
		folds.set(reading.billingDay, fold);
		foldReading(fold, reading);
		for (const [field, count] of Object.entries(missing) as [RequestField, number][]) {
			fold.missingFields[field] = (fold.missingFields[field] ?? 0) + count;
		}
		if (index % SAMPLE_EVERY === 0) sample.push(reading);
		index += 1;
	}
	return { folds, sample };
}
