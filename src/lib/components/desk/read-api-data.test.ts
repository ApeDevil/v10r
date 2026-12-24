import { describe, expect, it } from 'vitest';
import { apiCreated, apiError, apiOk } from '#lib/server/http/response.ts';
import { readApiData } from './read-api-data';

describe('readApiData', () => {
	it.each([
		['200', apiOk({ post: { id: 'pst_1' } })],
		['201', apiCreated({ post: { id: 'pst_1' } })],
	])('reads the value a %s answer wraps', async (_status, response) => {
		expect(await readApiData<{ post: { id: string } }>(response, 'Failed')).toEqual({ post: { id: 'pst_1' } });
	});

	it("shows the server's message for a refusal", async () => {
		await expect(readApiData(apiError(409, 'slug_exists', 'Slug taken'), 'Failed')).rejects.toThrow('Slug taken');
	});

	it.each([
		['an error page', new Response('<h1>502</h1>', { status: 502 })],
		['a success without data', new Response('{}')],
	])('falls back to the given text for %s', async (_case, response) => {
		await expect(readApiData(response, 'Failed')).rejects.toThrow('Failed');
	});
});
