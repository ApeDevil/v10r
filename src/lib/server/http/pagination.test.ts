/** The offset lists' page parameter: a caller cannot choose how many rows the database skips. */
import { describe, expect, it } from 'vitest';
import {
	decodeCursor,
	encodeCursor,
	MAX_PAGE,
	paginatedResponse,
	parseCursor,
	parseLimit,
	parsePagination,
	readPage,
} from './pagination';

const at = (query: string) => new URL(`https://example.test/list${query}`);

describe('readPage', () => {
	it.each([
		['', 1],
		['?page=3', 3],
		['?page=0', 1],
		['?page=-4', 1],
		['?page=2.7', 2],
		['?page=abc', 1],
		['?page=NaN', 1],
		['?page=Infinity', MAX_PAGE],
		['?page=1e9', MAX_PAGE],
		[`?page=${MAX_PAGE + 1}`, MAX_PAGE],
	])('%s reads as page %i', (query, page) => {
		expect(readPage(at(query))).toBe(page);
	});

	it('bounds the offset a list query can be asked for', () => {
		const { offset, pageSize } = parsePagination(at('?page=99999999&pageSize=99999'));
		expect(offset).toBe((MAX_PAGE - 1) * pageSize);
		expect(Number.isFinite(offset)).toBe(true);
	});
});

describe('parsePagination', () => {
	it.each([
		['', 50],
		['?pageSize=25', 25],
		['?pageSize=1.5', 1],
		['?pageSize=0.5', 50],
		['?pageSize=0', 50],
		['?pageSize=-3', 1],
		['?pageSize=abc', 50],
		['?pageSize=Infinity', 200],
		['?pageSize=1e21', 200],
	])('%s asks for %i rows', (query, pageSize) => {
		expect(parsePagination(at(query)).pageSize).toBe(pageSize);
	});
});

describe('parseLimit', () => {
	it.each([
		['', 20],
		['?limit=10', 10],
		['?limit=1.5', 1],
		['?limit=0.5', 20],
		['?limit=-1', 20],
		['?limit=abc', 20],
		['?limit=Infinity', 100],
		['?limit=1e21', 100],
	])('%s asks for %i rows', (query, limit) => {
		expect(parseLimit(at(query))).toBe(limit);
	});
});

describe('cursor', () => {
	it('round-trips the sort key it was built from', () => {
		const values = { createdAt: '2026-01-02T00:00:00.000Z', id: 'cmt_2', rank: 3, parent: null };
		expect(decodeCursor(encodeCursor(values))).toEqual(values);
	});

	it.each([
		['not base64', '%%%'],
		['base64 of no JSON', btoa('cmt_2')],
		['a number', btoa('7')],
		['null', btoa('null')],
		['a list', btoa('["cmt_2"]')],
		['a nested value', btoa('{"id":{"$ne":null}}')],
		['a NUL inside a value', btoa(JSON.stringify({ id: 'cmt\0' }))],
	])('reads %s as no cursor', (_name, cursor) => {
		expect(decodeCursor(cursor)).toBeNull();
		expect(parseCursor(at(`?cursor=${encodeURIComponent(cursor)}`))).toBeNull();
	});

	it('hands out a cursor only while there is another page', () => {
		const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
		const first = paginatedResponse(rows, 2, ({ id }) => ({ id }));
		expect(first).toMatchObject({ items: [{ id: 'a' }, { id: 'b' }], has_more: true });
		expect(decodeCursor(first.cursor ?? '')).toEqual({ id: 'b' });
		expect(paginatedResponse(rows, 3, ({ id }) => ({ id }))).toEqual({ items: rows, has_more: false });
	});
});
