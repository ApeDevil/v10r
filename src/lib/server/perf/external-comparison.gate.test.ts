import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
	COMPARED_ARMS,
	observeKnownDifferences,
	observeSharedContracts,
	recordedComparison,
	SHARED_CONTRACTS,
	unprotectedArm,
} from './external-comparison';
import { velociraptorArm } from './velociraptor-arm';

vi.mock('#lib/server/cache/client.ts', () => ({ redis: null }));

const FIXTURE = join(process.cwd(), 'scripts', 'perf', 'external-comparison');
const contractIds = SHARED_CONTRACTS.map((contract) => contract.id);

describe('external comparison', () => {
	beforeAll(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterAll(() => {
		vi.restoreAllMocks();
	});

	it('meets every shared contract, as recorded', async () => {
		const observed = await observeSharedContracts(velociraptorArm);
		expect(observed.filter((contract) => !contract.met)).toEqual([]);
		expect(observed).toEqual(recordedComparison.contracts.velociraptor);
	});

	it('fails every shared contract without protection, so each contract can tell the difference', async () => {
		const observed = await observeSharedContracts(unprotectedArm);
		expect(observed.filter((contract) => contract.met)).toEqual([]);
	});

	it('still differs from the alternative where the record says it does', async () => {
		const observed = await observeKnownDifferences(velociraptorArm);
		expect(observed).toEqual(recordedComparison.differences.velociraptor);
	});

	it('holds a record of the same contracts for every arm, all met by the alternative', () => {
		for (const arm of COMPARED_ARMS) {
			expect(recordedComparison.contracts[arm].map((contract) => contract.id)).toEqual(contractIds);
		}
		expect(recordedComparison.contracts.cockatiel.filter((contract) => !contract.met)).toEqual([]);
	});

	it('was recorded against the pinned alternative', () => {
		const { name, version, integrity, license } = recordedComparison.alternative;
		const manifest = JSON.parse(readFileSync(join(FIXTURE, 'package.json'), 'utf8'));
		expect(manifest.dependencies[name]).toBe(version);
		expect(readFileSync(join(FIXTURE, 'bun.lock'), 'utf8')).toContain(integrity);
		expect(license).toBe('MIT');
	});
});
