import { describe, expect, it } from 'vitest';
import { parseExactJson } from './exact-json.ts';

describe('parseExactJson', () => {
	it.each([
		'{"a":[1,1.50,-0.0,1e3,1.5E-7,0.1],"b: 1":"x\\": 12345678901234567890"}',
		'"a"',
		'[]',
		'0',
	])('accepts %s', (text) => expect(parseExactJson(text)).toEqual({ value: JSON.parse(text), exact: true }));

	it.each([
		'{"a":1,"a":2}',
		'{"a":{"b":1,"b":1}}',
		'12345678901234567890',
		'[0.12345678901234567891]',
		'1e999',
	])('sees what %s would lose', (text) => expect(parseExactJson(text)?.exact).toBe(false));

	it('answers null for anything else, and survives deep nesting', () => {
		expect(parseExactJson('{"a":}')).toBeNull();
		expect(parseExactJson('')).toBeNull();
		expect(parseExactJson(`${'['.repeat(5000)}${']'.repeat(5000)}`)?.exact).toBe(true);
	});
});
