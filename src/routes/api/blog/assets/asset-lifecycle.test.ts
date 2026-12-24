import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUBKEY_PURPOSES } from '#lib/server/security/subkey.ts';
import { signTicket } from '#lib/server/security/ticket.ts';

const KEY = 'blog/3f1a2b4c-5d6e-7f80-9012-3456789abcde.png';
const world = vi.hoisted(() => ({
	calls: [] as string[],
	linked: false,
	storeDown: false,
	head: { contentType: 'image/png', size: 10 },
}));

vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
	rateLimitResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('#lib/server/http/guards.ts', () => ({
	guardApiBlogAuthor: () => ({ user: { id: 'usr_1' } }),
	guardAssetOwnership: (asset: unknown) => ({ asset }),
}));
vi.mock('#lib/server/blog/asset-folders.ts', () => ({ getAssetFolder: vi.fn() }));
vi.mock('#lib/server/blog/index.ts', () => ({
	getAssetById: async () => ({ id: 'ast_1', storageKey: KEY }),
	updateAssetMetadata: vi.fn(),
	createAsset: async (data: object) => {
		world.calls.push('row created');
		return data;
	},
	deleteAsset: async () => {
		if (world.linked) throw Object.assign(new Error('Failed query'), { cause: { code: '23503' } });
		world.calls.push('row deleted');
	},
}));
vi.mock('#lib/server/store/blog/index.ts', async () => ({
	verifyUploadTicket: (
		await vi.importActual<typeof import('#lib/server/store/blog/mutations.ts')>('#lib/server/store/blog/mutations.ts')
	).verifyUploadTicket,
	confirmBlogUpload: async () => ({ key: KEY, etag: '', ...world.head }),
	deleteBlogObject: async () => {
		if (world.storeDown) throw new Error('unreachable');
		world.calls.push('object deleted');
	},
}));

const { DELETE } = await import('./[id]/+server');
const { POST: confirm } = await import('./confirm/+server');

const remove = () => DELETE({ params: { id: 'ast_1' }, locals: {} } as unknown as RequestEvent as never);

function confirmAs(userId: string) {
	const claims = { key: KEY, userId, fileName: 'a.png', mimeType: 'image/png', maxBytes: 100 };
	const ticket = signTicket(SUBKEY_PURPOSES.blogUploadTicket, claims, Date.now() + 60_000);
	const request = new Request('https://v10r.test', { method: 'POST', body: JSON.stringify({ key: KEY, ticket }) });
	return confirm({ request, locals: {} } as unknown as RequestEvent as never);
}

beforeEach(() => {
	world.calls = [];
	world.linked = false;
	world.storeDown = false;
	world.head = { contentType: 'image/png', size: 10 };
});

describe('deleting an asset', () => {
	it('removes the row, then the object', async () => {
		expect((await remove()).status).toBe(204);
		expect(world.calls).toEqual(['row deleted', 'object deleted']);
	});

	it('leaves the object of an asset a post still shows', async () => {
		world.linked = true;
		expect((await remove()).status).toBe(409);
		expect(world.calls).toEqual([]);
	});

	it('succeeds when only the store fails, leaving the object to the reaper', async () => {
		world.storeDown = true;
		vi.spyOn(console, 'error').mockImplementationOnce(() => {});
		expect((await remove()).status).toBe(204);
		expect(world.calls).toEqual(['row deleted']);
	});
});

describe('confirming an upload', () => {
	it('records what the store holds', async () => {
		const response = await confirmAs('usr_1');
		expect(response.status).toBe(201);
		expect((await response.json()).data.asset).toMatchObject({ mimeType: 'image/png', fileSize: 10 });
	});

	it.each([
		['another type than declared', { contentType: 'text/html', size: 10 }, 415],
		['more bytes than allowed', { contentType: 'image/png', size: 101 }, 413],
	])('refuses and deletes an object of %s', async (_case, head, status) => {
		world.head = head;
		expect((await confirmAs('usr_1')).status).toBe(status);
		expect(world.calls).toEqual(['object deleted']);
	});

	it("refuses another user's ticket before touching the store", async () => {
		expect((await confirmAs('usr_2')).status).toBe(403);
		expect(world.calls).toEqual([]);
	});
});
