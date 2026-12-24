import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { apiError, apiValidationError } from './response';

const API_ROUTES = join(process.cwd(), 'src', 'routes', 'api');

const PROTOCOL_ERROR_SHAPES = ['mcp/patterns/+server.ts', 'mcp/v10r-lab/+server.ts'];

const ROUTES_WITH_A_PAGE_GUARD = [
	'admin/analytics/pair/+server.ts',
	'admin/analytics/pair/[code]/+server.ts',
	'admin/analytics/recent/+server.ts',
];

const KIT_ERROR = /import\s*\{[^}]*(?<![\w$])error(?![\w$])[^}]*\}\s*from\s*['"]@sveltejs\/kit['"]/;
const PAGE_GUARD = /import\s*\{[^}]*\brequire(?:Admin|Auth)\b[^}]*\}/;
const BARE_ERROR = /\berror:\s*(?:['"`]|(?:\w+\.)*message\b)/;

const endpoints = (readdirSync(API_ROUTES, { recursive: true }) as string[])
	.filter((path) => path.endsWith('+server.ts'))
	.map((path) => ({ path, source: readFileSync(join(API_ROUTES, path), 'utf8') }));

const matching = (pattern: RegExp) =>
	endpoints
		.filter(({ source }) => pattern.test(source))
		.map(({ path }) => path)
		.sort();

describe('API error envelope', () => {
	it('is { error: { code, message, fields? } }', async () => {
		expect(await apiError(409, 'conflict', 'Taken.').json()).toEqual({
			error: { code: 'conflict', message: 'Taken.' },
		});
		const invalid = apiValidationError([{ message: 'Too short', path: [{ key: 'body' }] }] as never);
		expect(invalid.status).toBe(400);
		expect(await invalid.json()).toEqual({
			error: { code: 'validation_failed', message: 'Invalid request.', fields: { body: 'Too short' } },
		});
	});

	it('is what every endpoint answers with: none throws the framework error, whose body is { message }', () => {
		expect(endpoints.length).toBeGreaterThan(100);
		expect(matching(KIT_ERROR)).toEqual([]);
		expect(matching(PAGE_GUARD), 'guardApiUser/guardApiAdmin answer JSON; a page guard redirects').toEqual(
			ROUTES_WITH_A_PAGE_GUARD,
		);
	});

	it('is a bare string only where a protocol defines the error body', () => {
		expect(matching(BARE_ERROR)).toEqual(PROTOCOL_ERROR_SHAPES);
	});

	it.each([
		["import { error } from '@sveltejs/kit';", KIT_ERROR, true],
		["import { json, error as kitError } from '@sveltejs/kit';", KIT_ERROR, true],
		["import { redirect } from '@sveltejs/kit';", KIT_ERROR, false],
		["return Response.json({ error: 'nope' }, { status: 400 });", BARE_ERROR, true],
		['return Response.json({ error: err.message });', BARE_ERROR, true],
		["return apiError(400, 'invalid', 'Nope.');", BARE_ERROR, false],
	])('reads %s with %s as %s', (source, pattern, violates) => {
		expect(pattern.test(source)).toBe(violates);
	});
});
