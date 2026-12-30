import { describe, expect, it } from 'vitest';
import { outsideAddresses } from './outside-addresses.ts';

describe('which variables hold an address outside this machine', () => {
	it.each([
		['postgres://owner:secret@ep-cool-name.eu-central-1.aws.neon.tech/v10r'],
		['https://eu1-lucky-cat.upstash.io'],
		['http://127.0.0.1.example.com'],
		['http://localhost@example.com/'],
		['https://localhost.example.com'],
		['http://0.0.0.0:8080'],
		['http://10.0.0.4'],
		['http://[2001:db8::1]:5432'],
		['bolt+s://graph.example.com:7687'],
		['[{"url":"http://localhost:1"},{"url":"https://peer.example.com/a2a"}]'],
		['http://localhost:5173, https://www.example.com'],
	])('%s', (value) => {
		expect(outsideAddresses({ SOME_VALUE: value })).toEqual(['SOME_VALUE']);
	});

	it.each([
		['http://localhost:5190'],
		['postgres://postgres:local@localhost/postgres'],
		['http://127.0.0.1:5191'],
		['http://[::1]:5190'],
		['fake'],
		[''],
	])('not %s', (value) => {
		expect(outsideAddresses({ SOME_VALUE: value })).toEqual([]);
	});

	it('reads a bare host where the name says that it is an address', () => {
		expect(
			outsideAddresses({
				PAYMENTS_SANDBOX_NEON_ENDPOINT: 'ep-cool-name.aws.neon.tech',
				DATABASE_HOST: 'localhost:5432',
				PAYMENTS_SANDBOX_DATABASE_NAME: 'v10r',
			}),
		).toEqual(['PAYMENTS_SANDBOX_NEON_ENDPOINT']);
	});
});
