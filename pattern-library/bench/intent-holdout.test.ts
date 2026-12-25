import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FROZEN_SHA256 = {
	'ambiguity-holdout.json': 'fb4f59257e38332e9b4837b557868ff08aa25e14c9e8a91ee4c0cbff2bfdf7be',
	'ambiguity-holdout2.json': 'd8d777d087753fddfbace4b76948b382cf7fbeda6dfca8f308390541bea3820f',
	'intent-holdout.json': 'b056aa000c3be1e5d6fd95a93fd7e54c8c8f3e7795c801d110ca080f23d461ae',
	'intent-holdout2.json': '5f866f7fb12913177daa3545a217e29eb6b83224ddaf0ebb2cda064558994c3b',
	'language-holdout.json': '9fc5c74a8013aaefe31f549b67bc3e81d88f233c3d885d632f545dc8ed6e6df9',
};

describe('blind sets for discovery by intent', () => {
	it.each(Object.entries(FROZEN_SHA256))('%s is byte-identical to the frozen set', (file, digest) => {
		const bytes = readFileSync(new URL(file, import.meta.url));
		expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest);
	});
});
