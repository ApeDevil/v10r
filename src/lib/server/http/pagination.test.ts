/** The offset lists' page parameter: a caller cannot choose how many rows the database skips. */
import { describe, expect, it } from 'vitest';
import { MAX_PAGE, parsePagination, readPage } from './pagination';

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
