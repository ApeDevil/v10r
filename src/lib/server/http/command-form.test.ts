import { describe, expect, it } from 'vitest';
import { commandFields, MAX_COMMAND_FIELD_LENGTH, readCommandFields } from './command-form';

const form = (entries: Record<string, string | Blob>) => {
	const fd = new FormData();
	for (const [k, v] of Object.entries(entries)) fd.append(k, v);
	return fd;
};

describe('commandFields', () => {
	it('returns trimmed targets when every named field is present', () => {
		expect(commandFields(form({ id: ' abc ', userId: 'u1', extra: 'ignored' }), ['id', 'userId'])).toEqual({
			ok: true,
			fields: { id: 'abc', userId: 'u1' },
		});
	});

	it('refuses a missing or blank field instead of passing "null" on', () => {
		expect(commandFields(form({ id: '   ' }), ['id', 'userId'])).toEqual({
			ok: false,
			missing: ['id', 'userId'],
			malformed: [],
		});
	});

	it('refuses a file, an over-long value and control characters as malformed', () => {
		const r = commandFields(form({ a: new Blob(['x']), b: 'x'.repeat(MAX_COMMAND_FIELD_LENGTH + 1), c: 'id\u0000' }), [
			'a',
			'b',
			'c',
		]);
		expect(r).toEqual({ ok: false, missing: [], malformed: ['a', 'b', 'c'] });
	});

	it('reads a request body', async () => {
		const request = new Request('http://x/', { method: 'POST', body: form({ id: '42' }) });
		expect(await readCommandFields(request, ['id'])).toEqual({ ok: true, fields: { id: '42' } });
	});
});
