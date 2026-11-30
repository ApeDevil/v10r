import { describe, expect, it } from 'vitest';
import { secretsEqual } from './secret-compare';

describe('secretsEqual (S-4)', () => {
	it('is equality, with no throw and no shortcut on a length mismatch', () => {
		expect(secretsEqual('s3cret-value', 's3cret-value')).toBe(true);
		expect(secretsEqual('s3cret-valuE', 's3cret-value')).toBe(false);
		expect(secretsEqual('short', 'a-much-longer-configured-secret')).toBe(false);
		expect(secretsEqual('', 'x')).toBe(false);
		expect(secretsEqual('ünïcode', 'ünïcode')).toBe(true);
	});
});
