import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FROZEN_SHA256 = {
	'tasks.json': 'c329a5a37830e1d37eb2e2a849cfaecc1ba390dd9473cf2a015e88505cfe0104',
	'holdout.json': '0274a7a68008f3b0d4e53496821729e000a97038cfb47d04f4dace2e81cde342',
};

describe('agent context benchmark tasks', () => {
	for (const [file, frozen] of Object.entries(FROZEN_SHA256)) {
		it(`keeps ${file} byte-identical to the set the recorded runs used`, () => {
			const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(frozen);
		});
	}
});
