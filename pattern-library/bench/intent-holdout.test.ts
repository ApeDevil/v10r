import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FROZEN_SHA256 = 'b056aa000c3be1e5d6fd95a93fd7e54c8c8f3e7795c801d110ca080f23d461ae';
const bytes = readFileSync(new URL('./intent-holdout.json', import.meta.url));

describe('intent holdout', () => {
	it('is byte-identical to the frozen set', () => {
		expect(createHash('sha256').update(bytes).digest('hex')).toBe(FROZEN_SHA256);
	});
});
