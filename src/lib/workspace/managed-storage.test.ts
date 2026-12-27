import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId, newWriterId } from './identity.ts';
import { createManagedReference, type ManagedReferenceOptions } from './managed-reference.ts';
import {
	connectManagedStorage,
	type ManagedCall,
	type ManagedService,
	RequestNotSentError,
} from './managed-storage.ts';
import { MemoryFiles } from './memory-storage.ts';
import { type AllowancePlan, createResourceAccount } from './resource-account.ts';
import { remainingResource } from './resource-policy.ts';
import type { StorageAnswer } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { describeWorkspaceStorage } from './storage-contract.fixture.ts';

type Trouble = 'not-sent' | 'request-lost' | 'answer-lost' | 'signed-out';

const bytesPlan = (included: AllowancePlan['included']): AllowancePlan => ({
	resource: 'storage-bytes',
	included,
	resets: 'never',
	basis: 'example',
	usedBasis: 'measured',
});

/** The service behind a connection that has the listed troubles, one per attempt, and then works. */
function unreliable(service: ManagedService) {
	const troubles: Trouble[] = [];
	const received: ManagedCall[] = [];
	const lose = () => new TypeError('Failed to fetch');
	const connection: ManagedService = {
		...service,
		async call(call) {
			const trouble = troubles.shift();
			if (trouble === 'not-sent') throw new RequestNotSentError();
			if (trouble === 'request-lost') throw lose();
			if (trouble === 'signed-out') return { status: 'refused', reason: 'access-lost', stored: 'unchanged' };
			received.push(call);
			const answer = await service.call(call);
			if (trouble === 'answer-lost') throw lose();
			return answer;
		},
		async usage() {
			if (troubles.shift()) throw lose();
			return service.usage();
		},
	};
	return { connection, troubles, received };
}

async function opened(included: AllowancePlan['included'] = 1000, options: Partial<ManagedReferenceOptions> = {}) {
	const account = createResourceAccount({ plans: [bytesPlan(included)] });
	const files = new MemoryFiles();
	const service = createManagedReference({ workspace: newWorkspaceId(), account, files, ...options });
	const { connection, troubles, received } = unreliable(service);
	const { storage, usage } = await connectManagedStorage(connection, { waitBeforeRetry: async () => {} });
	const ref = { project: newProjectId(), document: newDocumentId() };
	accepted(await storage.createProject({ id: ref.project, name: 'Private plans' }));
	const create = (path: string, content: string, document = newDocumentId()) =>
		storage.createDocument(ref.project, { id: document, path }, content);
	const revision = accepted(await create('plan.md', 'x'.repeat(100), ref.document));
	const used = async () => (await usage())[0].used;
	return { account, files, service, storage, usage, used, ref, revision, create, troubles, received };
}

describeWorkspaceStorage('managed', async () => {
	const account = createResourceAccount({ plans: [bytesPlan(10_000_000)] });
	const service = createManagedReference({ workspace: newWorkspaceId(), account });
	const open = async () => (await connectManagedStorage(service)).storage;
	return { storage: await open(), reopen: open };
});

describe('a connection that fails', () => {
	it('stores and counts once when the answer to a save, a new document or an asset is lost', async () => {
		const { storage, ref, revision, troubles, received, files, used, create } = await opened();
		const stored = async (change: () => Promise<StorageAnswer<unknown>>) => {
			received.length = 0;
			troubles.push('answer-lost', 'answer-lost');
			accepted(await change());
			expect(received).toHaveLength(3);
			expect(new Set(received.map(({ request }) => request)).size).toBe(1);
		};
		await stored(() => storage.saveDocument(ref, 'y'.repeat(150), revision));
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(1);
		await stored(() => create('second.md', 'z'.repeat(30)));
		await stored(() => storage.addAsset(ref.project, { id: newAssetId(), path: 'a.png' }, new Uint8Array(20)));
		expect(await used()).toBe(200);
		expect(files.contentBytes()).toBe(200);
	});

	it('carries out simultaneous arrivals of one request once', async () => {
		const { service, ref, used } = await opened();
		const asset = { id: newAssetId(), path: 'a.png' };
		const call: ManagedCall = { request: 'r1', method: 'addAsset', input: [ref.project, asset, new Uint8Array(20)] };
		const answers = await Promise.all(Array.from({ length: 5 }, () => service.call(call)));
		expect(answers.map(refusalOf)).toEqual(Array(5).fill('done'));
		expect(await used()).toBe(120);
	});

	it('refuses the identity of one request for another', async () => {
		const { service, ref, revision, storage } = await opened();
		const call: ManagedCall = { request: 'r1', method: 'saveDocument', input: [ref, 'mine', revision] };
		await service.call(call);
		expect(refusalOf(await service.call({ ...call, input: [ref, 'other', revision] }))).toBe('failed');
		expect(accepted(await storage.readDocument(ref)).content).toBe('mine');
	});

	it('changes nothing twice when a request comes back after it was forgotten', async () => {
		const clock = { at: 0 };
		const { service, ref, revision, storage } = await opened(1000, { now: () => clock.at, rememberRequestsMs: 10 });
		const call: ManagedCall = { request: 'r1', method: 'saveDocument', input: [ref, 'mine', revision] };
		await service.call(call);
		clock.at = 11;
		expect(refusalOf(await service.call(call))).toBe('conflict');
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(1);
	});

	it.each([
		[['not-sent', 'not-sent', 'not-sent'], 'unchanged'],
		[['request-lost', 'request-lost', 'request-lost'], 'unknown'],
		[['answer-lost', 'not-sent', 'not-sent'], 'unknown'],
		[['answer-lost', 'signed-out'], 'unknown'],
		[['signed-out'], 'unchanged'],
	] as [Trouble[], string][])('says after %o that the stored text is %s', async (list, stored) => {
		const { storage, ref, revision, troubles } = await opened();
		troubles.push(...list);
		const answer = await storage.saveDocument(ref, 'new', revision);
		expect(answer).toEqual({ status: 'refused', reason: 'access-lost', stored });
		expect(troubles).toEqual([]);
	});

	it('does not call a failed read a possible change', async () => {
		const { storage, ref, troubles } = await opened();
		troubles.push('answer-lost', 'answer-lost', 'answer-lost');
		expect(await storage.readDocument(ref)).toMatchObject({ status: 'refused', stored: 'unchanged' });
	});

	it('waits longer before each further attempt and then stops', async () => {
		const { service, ref } = await opened();
		const waits: number[] = [];
		const { connection, troubles } = unreliable(service);
		const waitBeforeRetry = async (attempt: number) => void waits.push(attempt);
		const { storage } = await connectManagedStorage(connection, { attempts: 4, waitBeforeRetry });
		troubles.push('not-sent', 'not-sent', 'not-sent', 'not-sent', 'not-sent');
		expect(refusalOf(await storage.readDocument(ref))).toBe('access-lost');
		expect([waits, troubles.length]).toEqual([[0, 1, 2], 1]);
	});

	it('shows no numbers it could not read', async () => {
		const { usage, troubles } = await opened();
		troubles.push('request-lost');
		const [unread] = await usage();
		expect(unread).toMatchObject({ resource: 'storage-bytes', included: 'unknown', used: 'unknown', held: 'unknown' });
		expect(remainingResource(unread)).toEqual({ state: 'unknown' });
		expect((await usage())[0].used).toBe(100);
	});
});

describe('the storage allowance', () => {
	it('counts documents and assets as they are now, not earlier revisions or recovery copies', async () => {
		const { storage, ref, revision, used, create } = await opened();
		const second = accepted(await storage.saveDocument(ref, 'ü'.repeat(100), revision));
		expect(await used()).toBe(200);
		accepted(
			await storage.keepRecovery(ref.project, {
				document: ref.document,
				writer: newWriterId(),
				base: second,
				content: 'r'.repeat(500),
			}),
		);
		accepted(await storage.moveDocument(ref, 'archive/plan.md'));
		expect(await used()).toBe(200);
		accepted(await create('b.md', 'b'));
		accepted(await storage.deleteDocument(ref, accepted(await storage.readDocument(ref)).revision));
		expect(await used()).toBe(1);
	});

	it('takes what fits exactly and refuses one byte more, changing nothing', async () => {
		const { storage, ref, files, create } = await opened(150);
		accepted(await create('fits.md', 'f'.repeat(50)));
		const before = files.contents();
		expect(await create('over.md', 'o')).toEqual({ status: 'refused', reason: 'no-space', stored: 'unchanged' });
		const asset = storage.addAsset(ref.project, { id: newAssetId(), path: 'a.png' }, new Uint8Array(1));
		expect(refusalOf(await asset)).toBe('no-space');
		expect(files.contents()).toEqual(before);
	});

	it('gives the last space to one of two simultaneous requests', async () => {
		const { create, used } = await opened(150);
		const answers = await Promise.all(['left.md', 'right.md'].map((path) => create(path, 'x'.repeat(50))));
		expect(answers.map(refusalOf).sort()).toEqual(['done', 'no-space']);
		expect(await used()).toBe(150);
	});

	it('over a reduced allowance still reads, shrinks, moves, keeps recovery copies and deletes', async () => {
		const { account, storage, ref, revision, usage, create } = await opened(1000);
		account.setPlans([bytesPlan(60)]);
		expect(remainingResource((await usage())[0])).toEqual({ state: 'over', by: 40 });
		expect(accepted(await storage.readDocument(ref)).content).toHaveLength(100);
		expect(refusalOf(await storage.saveDocument(ref, 'x'.repeat(101), revision))).toBe('no-space');
		expect(refusalOf(await create('new.md', 'n'))).toBe('no-space');
		const copy = { document: ref.document, writer: newWriterId(), base: revision, content: 'x'.repeat(101) };
		accepted(await storage.keepRecovery(ref.project, copy));
		const shorter = accepted(await storage.saveDocument(ref, 'x'.repeat(90), revision));
		const moved = accepted(await storage.moveDocument(ref, 'moved.md'));
		expect(shorter).not.toBe(revision);
		accepted(await storage.deleteDocument(ref, moved));
		accepted(await create('new.md', 'n'));
	});

	it('names a conflict before a lack of space', async () => {
		const { storage, ref, revision } = await opened(100);
		accepted(await storage.saveDocument(ref, 'short', revision));
		expect(refusalOf(await storage.saveDocument(ref, 'x'.repeat(500), revision))).toBe('conflict');
	});

	it('stores nothing more against an allowance it cannot read, and does not call that full', async () => {
		const { account, storage, ref, revision, create } = await opened();
		account.setPlans([bytesPlan('unknown')]);
		expect(refusalOf(await create('new.md', 'n'))).toBe('failed');
		accepted(await storage.saveDocument(ref, 'shorter', revision));
	});

	it('finds the use again from what is stored', async () => {
		const { files, storage } = await opened();
		const account = createResourceAccount({ plans: [bytesPlan(1000)] });
		createManagedReference({ workspace: storage.workspace, account, files });
		expect(account.usage()[0].used).toBe(100);
	});
});

it('puts no name, path or text into a refusal', async () => {
	const { storage, ref, revision, create, troubles } = await opened(150);
	const refusals = [await create('SECRET.md', 'SECRET'.repeat(20)), await storage.moveDocument(ref, '../SECRET.md')];
	troubles.push('answer-lost', 'signed-out');
	refusals.push(await storage.saveDocument(ref, 'SECRET', revision));
	expect(refusals.map(refusalOf)).toEqual(['no-space', 'invalid-path', 'access-lost']);
	expect(inspect(refusals, { depth: null })).not.toMatch(/SECRET|plan/);
});
