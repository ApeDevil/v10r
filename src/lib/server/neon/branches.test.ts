import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveTargets, TargetsError } = await import('./branches');

type BranchFields = Record<string, unknown>;
const branch = (id: string, over: BranchFields = {}) => ({
	id,
	name: id,
	parent_id: 'br-prod',
	created_at: '2026-12-01T00:00:00Z',
	updated_at: '2026-12-01T00:00:00Z',
	default: false,
	protected: false,
	...over,
});

function neonHolds(...branches: BranchFields[]) {
	const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
		const found = branches.find((b) => url.endsWith(`/branches/${b.id}`));
		return { ok: !!found, status: found ? 200 : 404, json: async () => ({ branch: found }) } as unknown as Response;
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

beforeEach(() => {
	process.env.NEON_API_KEY = 'key';
	process.env.NEON_PROJECT_ID = 'project';
	process.env.NEON_DEV_BRANCH_ID = 'br-dev';
});

afterEach(() => {
	vi.unstubAllGlobals();
	for (const name of ['NEON_API_KEY', 'NEON_PROJECT_ID', 'NEON_DEV_BRANCH_ID', 'NEON_PARENT_BRANCH_ID'])
		delete process.env[name];
});

describe('resolveTargets', () => {
	it('resets the dev branch from its own parent, or from the configured one', async () => {
		neonHolds(branch('br-dev'));
		expect(await resolveTargets()).toEqual({ devBranchId: 'br-dev', parentBranchId: 'br-prod' });
		process.env.NEON_PARENT_BRANCH_ID = 'br-staging';
		expect(await resolveTargets()).toEqual({ devBranchId: 'br-dev', parentBranchId: 'br-staging' });
	});

	it.each([
		['the default branch', { default: true }],
		['a protected branch', { protected: true }],
		['a root branch', { parent_id: null }],
	])('refuses to overwrite %s, even with a parent configured', async (_what, fields) => {
		process.env.NEON_DEV_BRANCH_ID = 'br-prod';
		process.env.NEON_PARENT_BRANCH_ID = 'br-dev';
		const fetchMock = neonHolds(branch('br-prod', fields));
		await expect(resolveTargets()).rejects.toBeInstanceOf(TargetsError);
		expect(fetchMock.mock.calls.every(([, init]) => (init?.method ?? 'GET') === 'GET')).toBe(true);
	});

	it('refuses when no dev branch is named, without calling Neon', async () => {
		delete process.env.NEON_DEV_BRANCH_ID;
		const fetchMock = neonHolds();
		await expect(resolveTargets()).rejects.toBeInstanceOf(TargetsError);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
