import { describe, expect, it } from 'vitest';
import { keepLatestProofs, type TransportProof } from './proof-record.ts';

const proof = (service: string, measuredAt: string): TransportProof => ({
	service,
	measuredAt,
	runtime: { node: '22.24.0', openssl: '3.5.0' },
	result: 'hybrid',
});

describe('keeping transport proofs', () => {
	it('replaces a service measured again and keeps the dated proof of one that was not', () => {
		const earlier = [proof('website', '2027-01-02'), proof('email', '2027-01-02')];
		expect(keepLatestProofs(earlier, [proof('website', '2027-02-01')])).toEqual([
			proof('email', '2027-01-02'),
			proof('website', '2027-02-01'),
		]);
	});
});
