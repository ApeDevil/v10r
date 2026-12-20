import { isBot } from '#lib/analytics/collect-policy.ts';
import { classifyBot } from '#lib/server/analytics/index.ts';
import type { CensusFold } from '#lib/server/db/schema/analytics/crawler-census.ts';

export const FOLD_KEY_LIMIT = 200;
export const OVERFLOW_KEY = '(overflow)';
export const MISSING_VALUE = '(missing)';
export const SCRUBBED_ADDRESS = '[address]';
const AGENT_LENGTH = 240;
const PATH_LENGTH = 300;

export const REQUEST_FIELDS = [
	'requestHostname',
	'requestPath',
	'requestMethod',
	'httpStatus',
	'route',
	'pathType',
	'cacheResult',
	'edgeNetworkRegion',
	'clientIpCountry',
	'clientUserAgent',
	'wafAction',
] as const;

export const FOLD_DIMENSIONS = [
	'caller',
	'category',
	'addressFamily',
	'host',
	'delivery',
	'cache',
	'statusClass',
	'country',
	'edge',
	'method',
	'firewall',
	'browserShapedAgent',
] as const;

export type FoldDimension = (typeof FOLD_DIMENSIONS)[number];

export interface RequestReading {
	caller: string;
	category: string;
	addressFamily: string;
	host: string;
	delivery: string;
	cache: string;
	statusClass: string;
	country: string;
	edge: string;
	method: string;
	firewall: string;
	userAgent: string;
}

export function scrubAddressText(text: string): string {
	return text
		.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, SCRUBBED_ADDRESS)
		.replace(/(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi, SCRUBBED_ADDRESS)
		.replace(/(?<![\w:])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\w:])/gi, SCRUBBED_ADDRESS);
}

function text(record: Record<string, unknown>, field: (typeof REQUEST_FIELDS)[number]): string | null {
	const value = record[field];
	if (typeof value === 'string' && value !== '') return value;
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	return null;
}

export function callerOf(userAgent: string | null): { caller: string; category: string } {
	if (userAgent === null) return { caller: 'no-agent', category: 'unclassified' };
	const identity = classifyBot(userAgent);
	if (isBot(userAgent) || !/^mozilla\//i.test(userAgent) || identity.family !== 'other') {
		return { caller: identity.family, category: identity.category };
	}
	return { caller: 'browser-shaped', category: 'browser-shaped' };
}

export function addressFamilyOf(route: string | null, path: string | null): string {
	const [bare, query] = (path ?? '').split('?', 2);
	const base = route ?? (bare ? scrubAddressText(bare).slice(0, PATH_LENGTH) : MISSING_VALUE);
	if (!query) return base;
	const names = [...new Set(new URLSearchParams(query).keys())].sort();
	return names.length === 0 ? base : `${base}?${names.join('&').slice(0, PATH_LENGTH)}`;
}

function statusClassOf(status: string | null): string {
	const code = Number(status);
	if (status === null || !Number.isInteger(code)) return MISSING_VALUE;
	return code >= 100 && code < 600 ? `${Math.floor(code / 100)}xx` : 'other';
}

export function readRequest(record: Record<string, unknown>): RequestReading {
	const userAgent = text(record, 'clientUserAgent');
	return {
		...callerOf(userAgent),
		addressFamily: addressFamilyOf(text(record, 'route'), text(record, 'requestPath')),
		host: text(record, 'requestHostname') ?? MISSING_VALUE,
		delivery: text(record, 'pathType') ?? MISSING_VALUE,
		cache: text(record, 'cacheResult') ?? MISSING_VALUE,
		statusClass: statusClassOf(text(record, 'httpStatus')),
		country: text(record, 'clientIpCountry') ?? MISSING_VALUE,
		edge: text(record, 'edgeNetworkRegion') ?? MISSING_VALUE,
		method: text(record, 'requestMethod') ?? MISSING_VALUE,
		firewall: text(record, 'wafAction') ?? MISSING_VALUE,
		userAgent: (userAgent ?? MISSING_VALUE).slice(0, AGENT_LENGTH),
	};
}

export function emptyFold(): CensusFold {
	return {
		records: 0,
		weighted: true,
		by: Object.fromEntries(FOLD_DIMENSIONS.map((dimension) => [dimension, {}])),
		combinations: {},
	};
}

function addCount(table: Record<string, number>, key: string, count: number): void {
	const bucket = key in table || Object.keys(table).length < FOLD_KEY_LIMIT ? key : OVERFLOW_KEY;
	table[bucket] = (table[bucket] ?? 0) + count;
}

export function foldReading(fold: CensusFold, reading: RequestReading, weight: number): void {
	fold.records += 1;
	for (const dimension of FOLD_DIMENSIONS) {
		const table = fold.by[dimension] ?? {};
		fold.by[dimension] = table;
		if (dimension === 'browserShapedAgent') {
			if (reading.caller === 'browser-shaped') addCount(table, reading.userAgent, weight);
			continue;
		}
		addCount(table, reading[dimension], weight);
	}
	addCount(
		fold.combinations,
		[reading.caller, reading.addressFamily, reading.delivery, reading.cache, reading.statusClass].join(' | '),
		weight,
	);
}

function roundTable(table: Record<string, number>): Record<string, number> {
	return Object.fromEntries(Object.entries(table).map(([key, count]) => [key, Math.round(count)]));
}

export function roundFold(fold: CensusFold): CensusFold {
	return {
		...fold,
		by: Object.fromEntries(Object.entries(fold.by).map(([dimension, table]) => [dimension, roundTable(table)])),
		combinations: roundTable(fold.combinations),
	};
}
