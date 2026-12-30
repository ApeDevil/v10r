import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createBackup } from './create-backup.ts';
import { createWorkspaceIn } from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { createFolderStorage } from './folder-storage.ts';
import {
	type DocumentRef,
	newAssetId,
	newDocumentId,
	newProjectId,
	newWorkspaceId,
	newWriterId,
	type ProjectId,
} from './identity.ts';
import { createManagedReference, type ManagedReferenceOptions } from './managed-reference.ts';
import { connectManagedStorage, type ManagedCall, type ManagedService } from './managed-storage.ts';
import { MemoryFiles } from './memory-storage.ts';
import { openBackup, restoreFromBackup } from './open-backup.ts';
import { everythingIn } from './project-transfer.fixture.ts';
import {
	consentToTransfer,
	type PreparedTransfer,
	prepareTransfer,
	type TransferDestination,
	type TransferRequest,
	type TransferWatch,
	UNKNOWN_DISK_SPACE,
} from './project-transfer.ts';
import { createResourceAccount } from './resource-account.ts';
import type { WorkspaceStorage } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';

const PLAN = '\uFEFFGrüße, 日本語, 👩‍🔬\r\n[chart](../images/chart.png) [table](../table.csv)\n';
const PIXELS = new Uint8Array([0, 255, 137, 80, 13, 10, 26]);

type Place = TransferDestination & { storage: WorkspaceStorage };

async function inFolder() {
	const disk = new PretendDisk();
	disk.put('Mine');
	const connection = await createWorkspaceIn(disk.folder('Mine'), 'Mine');
	if (connection.status !== 'connected') throw new Error(connection.status);
	const { folder, workspace } = connection;
	const reopened = () => createFolderStorage(folder, workspace, { historyApartMs: 0 });
	const storage = reopened();
	const at = (reached: WorkspaceStorage): Place => ({
		kind: 'device',
		name: 'Mine',
		storage: reached,
		allowances: async () => UNKNOWN_DISK_SPACE,
	});
	return { disk, storage, place: at(storage), reopened: () => at(reopened()) };
}

type Interference = (call: ManagedCall, sent: number) => 'offline' | 'answer-lost' | undefined;

/** `interfere` sees every request before the service does. */
async function inService({
	included = 1_000_000,
	...options
}: { included?: number } & Partial<ManagedReferenceOptions> = {}) {
	const account = createResourceAccount({
		plans: [{ resource: 'storage-bytes', included, resets: 'never', basis: 'example', usedBasis: 'measured' }],
	});
	const files = new MemoryFiles();
	const service = createManagedReference({ workspace: newWorkspaceId(), account, files, ...options });
	const calls: ManagedCall[] = [];
	const connection: ManagedService & { interfere?: Interference } = {
		...service,
		async call(call) {
			calls.push(call);
			const trouble = connection.interfere?.(call, calls.length);
			if (trouble === 'offline') throw new TypeError('Failed to fetch');
			const answer = await service.call(call);
			if (trouble === 'answer-lost') throw new TypeError('Failed to fetch');
			return answer;
		},
	};
	const { storage, usage } = await connectManagedStorage(connection, { waitBeforeRetry: async () => {} });
	const place: Place = { kind: 'service', name: 'Example service', storage, allowances: usage };
	const used = () => account.usage()[0];
	return { account, files, calls, connection, storage, place, used };
}

/** Two documents, one with earlier revisions, and an asset. */
async function fill(storage: WorkspaceStorage, saves = 3) {
	const id = newProjectId();
	accepted(await storage.createProject({ id, name: 'Budget: 2027?' }));
	const plan: DocumentRef = { project: id, document: newDocumentId() };
	const table: DocumentRef = { project: id, document: newDocumentId() };
	let revision = accepted(await storage.createDocument(id, { id: plan.document, path: 'notes/plan.md' }, 'draft 0'));
	for (let save = 1; save < saves; save++)
		revision = accepted(await storage.saveDocument(plan, `draft ${save}`, revision));
	accepted(await storage.saveDocument(plan, PLAN, revision));
	accepted(await storage.createDocument(id, { id: table.document, path: 'table.csv' }, ''));
	accepted(await storage.addAsset(id, { id: newAssetId(), path: 'images/chart.png' }, PIXELS));
	return { id, plan, table };
}

async function save(storage: WorkspaceStorage, ref: DocumentRef, text: string) {
	const { revision } = accepted(await storage.readDocument(ref));
	return accepted(await storage.saveDocument(ref, text, revision));
}

async function prepared(request: TransferRequest, watch?: TransferWatch): Promise<PreparedTransfer> {
	const answer = await prepareTransfer(request, watch);
	if (answer.status !== 'prepared') throw new Error(inspect(answer));
	return answer;
}
const agreeAndRun = ({ disclosure, run }: PreparedTransfer, watch?: TransferWatch) =>
	run(consentToTransfer(disclosure), watch);

/** A filled folder, an empty service, and the copy prepared between them. */
async function readyToCopy(options?: Parameters<typeof inService>[0]) {
	const folder = await inFolder();
	const project = await fill(folder.storage);
	const service = await inService(options);
	const request = { project: project.id, from: folder.place, to: service.place };
	const transfer = await prepared(request);
	const before = folder.disk.contents();
	service.calls.length = 0;
	return { folder, service, project, request, transfer, before };
}

describe('a project that travels', () => {
	it('from a folder to a service and on into a fresh folder keeps every byte, identity and earlier revision', async () => {
		const { folder, service, project, transfer, before } = await readyToCopy();
		const expected = await everythingIn(folder.storage, project.id);
		expect(expected.texts['notes/plan.md']).toEqual([PLAN, 'draft 2', 'draft 1', 'draft 0']);
		expect(await agreeAndRun(transfer)).toEqual({ status: 'verified', copy: 'there', project: project.id });
		expect(await everythingIn(service.storage, project.id)).toEqual(expected);
		expect(folder.disk.contents()).toEqual(before);

		const there = service.files.contents();
		const fresh = await inFolder();
		const back = await prepared({ project: project.id, from: service.place, to: fresh.place });
		expect(await agreeAndRun(back)).toMatchObject({ status: 'verified', project: project.id });
		expect(await everythingIn(fresh.storage, project.id)).toEqual(expected);
		expect(service.files.contents()).toEqual(there);
	});

	it('can be worked on where it arrived, and its history goes on', async () => {
		const { service, project, transfer } = await readyToCopy();
		await agreeAndRun(transfer);
		await save(service.storage, project.plan, 'after the move');
		const { texts } = await everythingIn(service.storage, project.id);
		expect(texts['notes/plan.md'].slice(0, 3)).toEqual(['after the move', PLAN, 'draft 2']);
	});

	it('is one chosen project and not its neighbours', async () => {
		const { folder, service, project, transfer } = await readyToCopy();
		await fill(folder.storage);
		await agreeAndRun(transfer);
		expect(accepted(await service.storage.projects())).toMatchObject([
			{ state: 'ready', id: project.id, name: 'Budget: 2027?' },
		]);
	});

	it('sends equal contents once', async () => {
		const { folder, service, project, request } = await readyToCopy();
		await save(folder.storage, project.table, PLAN);
		await save(folder.storage, project.table, 'draft 1');
		service.calls.length = 0;
		expect((await agreeAndRun(await prepared(request))).status).toBe('verified');
		const sent = service.calls.filter(({ method }) => method === 'placeContent').map(({ input }) => input[1]);
		expect(sent).toHaveLength(5);
		expect(new Set(sent).size).toBe(5);
	});

	it('may be empty', async () => {
		const [folder, service] = [await inFolder(), await inService()];
		const id = newProjectId();
		accepted(await folder.storage.createProject({ id, name: 'Empty' }));
		const transfer = await prepared({ project: id, from: folder.place, to: service.place });
		expect((await agreeAndRun(transfer)).status).toBe('verified');
	});

	it('goes back beside the one it came from as a separate project, also when that is tried twice', async () => {
		const { folder, service, project, transfer } = await readyToCopy();
		await agreeAndRun(transfer);
		await save(service.storage, project.plan, 'written in the service');
		const request = { project: project.id, from: service.place, to: folder.place };
		expect(await prepareTransfer(request)).toEqual({
			status: 'refused',
			at: 'destination',
			reason: 'identity-taken',
		});
		const separate = await prepared({ ...request, separateAs: 'Budget (service)' });
		const first = await agreeAndRun(separate);
		expect(first).toMatchObject({ status: 'verified', project: separate.disclosure.to.project });
		expect(await agreeAndRun(separate)).toEqual(first);
		expect(separate.disclosure.to.project).not.toBe(project.id);
		const names = accepted(await folder.storage.projects()).map((summary) => 'name' in summary && summary.name);
		expect(names.sort()).toEqual(['Budget (service)', 'Budget: 2027?']);
		expect(accepted(await folder.storage.readDocument(project.plan)).content).toBe(PLAN);
	});
});

describe('what a person is told and agrees to', () => {
	it('names the places, amounts, room and everything that stays behind', async () => {
		const folder = await inFolder();
		const { id, plan, table } = await fill(folder.storage, 12);
		const text = '[a](private.txt) [b](table.csv) [c](../Other/x.md) [d](images/chart.png)';
		const index = newDocumentId();
		accepted(await folder.storage.createDocument(id, { id: index, path: 'index.md' }, text));
		const { revision } = accepted(await folder.storage.readDocument(plan));
		const copy = { document: plan.document, writer: newWriterId(), base: revision, content: 'unsaved' };
		accepted(await folder.storage.keepRecovery(id, copy));
		const tableFile = Object.keys(folder.disk.contents()).find((path) => path.endsWith('/table.csv')) ?? '';
		folder.disk.put(tableFile.replace('table.csv', 'private.txt'), 'never listed');
		folder.disk.delete(tableFile);
		const service = await inService({ historyRevisions: 4 });
		const { disclosure, run } = await prepared({ project: id, from: folder.place, to: service.place });
		const bytes = new TextEncoder().encode(PLAN + text).length + PIXELS.length;
		expect(disclosure).toMatchObject({
			from: { kind: 'device', name: 'Mine' },
			to: { kind: 'service', name: 'Example service', lasting: 'tab', project: id, projectName: 'Budget: 2027?' },
			alreadyThere: false,
			documents: [plan.document, index],
			bytes,
			earlierRevisions: { copied: 4, notCopied: 6 },
			room: { state: 'within', remaining: 1_000_000 },
			filesNotCopied: [{ id: table.document, path: 'table.csv', reason: 'missing' }],
			unlisted: 1,
			unsavedTexts: 1,
		});
		expect(disclosure.brokenLinks).toEqual([
			{ document: plan.document, target: '../table.csv' },
			{ document: index, target: 'private.txt' },
			{ document: index, target: 'table.csv' },
			{ document: index, target: '../Other/x.md' },
		]);
		expect((await run(consentToTransfer(disclosure))).status).toBe('verified');
		expect(JSON.stringify([...service.files.contents()])).not.toMatch(/never listed|unsaved/);
	});

	it('sends no content before the consent, and none for another one', async () => {
		const { folder, service, project, request, transfer } = await readyToCopy();
		await prepared(request);
		const sent = () => service.calls.filter(({ method }) => method !== 'openProject');
		expect(sent()).toEqual([]);
		const other = consentToTransfer((await prepared(request)).disclosure);
		for (const consent of [null, other, consentToTransfer({ ...transfer.disclosure, bytes: 1 })])
			expect(await transfer.run(consent)).toEqual({ status: 'not-agreed', copy: 'none' });
		expect(sent()).toEqual([]);
		expect(refusalOf(await service.storage.openProject(project.id))).toBe('missing');
		expect(accepted(await folder.storage.projects())).toHaveLength(1);
	});

	it('says which files are too large for the destination, and copies the rest', async () => {
		const { folder, project } = await readyToCopy();
		const service = await inService({ maxDocumentBytes: 10, maxAssetBytes: 3 });
		const transfer = await prepared({ project: project.id, from: folder.place, to: service.place });
		expect(transfer.disclosure.filesNotCopied.map(({ path, reason }) => [path, reason])).toEqual([
			['notes/plan.md', 'too-large'],
			['images/chart.png', 'too-large'],
		]);
		expect((await agreeAndRun(transfer)).status).toBe('verified');
	});
});

describe('room at the destination', () => {
	it('is checked before anything is sent', async () => {
		const { service, transfer, project, request } = await readyToCopy();
		service.account.setPlans([
			{ resource: 'storage-bytes', included: 10, resets: 'never', basis: 'example', usedBasis: 'measured' },
		]);
		const outcome = { status: 'refused', at: 'destination', copy: 'none' };
		expect(await agreeAndRun(transfer)).toEqual({ ...outcome, reason: 'allowance-exhausted' });
		expect((await prepared(request)).disclosure.room).toEqual({ state: 'within', remaining: 10 });
		service.account.setPlans([]);
		expect(await agreeAndRun(transfer)).toEqual({ ...outcome, reason: 'allowance-unknown' });
		expect((await prepared(request)).disclosure.room).toEqual({ state: 'unknown' });
		expect(service.calls.every(({ method }) => method === 'openProject')).toBe(true);
		expect(refusalOf(await service.storage.openProject(project.id))).toBe('missing');
	});

	it('is set aside by the service, so work that arrives meanwhile cannot take it', async () => {
		const { service, transfer } = await readyToCopy({ included: 100 });
		const other = newProjectId();
		accepted(await service.storage.createProject({ id: other, name: 'Other' }));
		const attempts: string[] = [];
		const create = async () => {
			const document = { id: newDocumentId(), path: `${attempts.length}.md` };
			attempts.push(refusalOf(await service.storage.createDocument(other, document, 'x'.repeat(60))));
		};
		const pending: Promise<void>[] = [];
		const outcome = await agreeAndRun(transfer, { onProgress: () => void pending.push(create()) });
		await Promise.all(pending);
		expect(outcome.status).toBe('verified');
		expect(new Set(attempts)).toEqual(new Set(['no-space']));
		expect(service.used()).toMatchObject({ used: transfer.disclosure.bytes, held: 0 });
	});

	it('may be gone in the moment it is asked for, and then nothing stays there', async () => {
		const { service, project, transfer } = await readyToCopy({ included: 200 });
		const other = newProjectId();
		accepted(await service.storage.createProject({ id: other, name: 'Other' }));
		const { allowances } = service.place;
		service.place.allowances = async () => {
			const seen = await allowances();
			const document = { id: newDocumentId(), path: 'late.md' };
			accepted(await service.storage.createDocument(other, document, 'x'.repeat(150)));
			return seen;
		};
		expect(await agreeAndRun(transfer)).toEqual({
			status: 'refused',
			at: 'destination',
			reason: 'no-space',
			copy: 'none',
		});
		expect(refusalOf(await service.storage.openProject(project.id))).toBe('missing');
		expect(service.used()).toMatchObject({ used: 150, held: 0 });
	});

	it('on a full disk leaves the folder as it was', async () => {
		const { service, project, transfer } = await readyToCopy();
		await agreeAndRun(transfer);
		const fresh = await inFolder();
		const before = fresh.disk.contents();
		const back = await prepared({ project: project.id, from: service.place, to: fresh.place });
		Object.assign(fresh.disk, { failWritesWith: 'QuotaExceededError', failOnly: /chart\.png$/ });
		expect(await agreeAndRun(back)).toMatchObject({ status: 'refused', reason: 'no-space', copy: 'none' });
		expect(fresh.disk.contents()).toEqual({ ...before, 'Mine/projects/': '' });
		fresh.disk.failWritesWith = null;
		expect((await agreeAndRun(back)).status).toBe('verified');
	});
});

describe('cancelling', () => {
	it('leaves nothing or a complete copy, wherever it happens, and can be done again', async () => {
		const seen = new Set<string>();
		for (let stopAt = 1; stopAt < 20; stopAt++) {
			const { folder, service, project, transfer, before } = await readyToCopy();
			const stop = new AbortController();
			let steps = 0;
			const onProgress = () => {
				if (++steps === stopAt) stop.abort();
			};
			const outcome = await agreeAndRun(transfer, { signal: stop.signal, onProgress });
			if (outcome.status === 'verified') break;
			expect(outcome.status).toBe('cancelled');
			seen.add(outcome.copy);
			const opened = refusalOf(await service.storage.openProject(project.id));
			expect(opened).toBe(outcome.copy === 'none' ? 'missing' : 'done');
			if (outcome.copy === 'none') expect(service.used()).toMatchObject({ used: 0, held: 0 });
			expect(folder.disk.contents()).toEqual(before);
			expect((await agreeAndRun(transfer)).status).toBe('verified');
		}
		expect(seen).toEqual(new Set(['none', 'there']));
	});

	it('works before and during the preparation', async () => {
		const { request } = await readyToCopy();
		expect(await prepareTransfer(request, { signal: AbortSignal.abort() })).toEqual({ status: 'cancelled' });
		const stop = new AbortController();
		const watch = { signal: stop.signal, onProgress: () => stop.abort() };
		expect(await prepareTransfer(request, watch)).toEqual({ status: 'cancelled' });
	});
});

describe('an interruption', () => {
	it('of the connection at any request leaves no half project, and the same transfer finishes later', async () => {
		const copies = new Set<string>();
		for (const trouble of ['offline', 'answer-lost'] as const)
			for (let from = 1; from < 60; from++) {
				const { service, project, transfer, folder, before } = await readyToCopy();
				service.connection.interfere = (_, sent) => (sent >= from ? trouble : undefined);
				const outcome = await agreeAndRun(transfer);
				if (outcome.status === 'verified') break;
				expect(outcome).toMatchObject({ status: 'refused', at: 'destination', reason: 'access-lost' });
				copies.add(outcome.copy);
				service.connection.interfere = undefined;
				const opened = await service.storage.openProject(project.id);
				if (opened.status === 'done') expect(opened.value).toMatchObject({ missing: [], unlisted: [] });
				if (outcome.copy !== 'unknown') expect(refusalOf(opened)).toBe(outcome.copy === 'none' ? 'missing' : 'done');
				expect(await agreeAndRun(transfer)).toMatchObject({ status: 'verified' });
				expect(service.used()).toMatchObject({ used: transfer.disclosure.bytes, held: 0 });
				expect(accepted(await service.storage.projects())).toHaveLength(1);
				expect(folder.disk.contents()).toEqual(before);
			}
		expect(copies).toEqual(new Set(['none', 'unknown', 'there']));
	});

	it('of single answers is repeated without a second copy or a second count', async () => {
		const { service, transfer } = await readyToCopy();
		const lost = new Set<string>();
		service.connection.interfere = ({ request }) => {
			if (lost.has(request)) return undefined;
			lost.add(request);
			return 'answer-lost';
		};
		expect((await agreeAndRun(transfer)).status).toBe('verified');
		expect(service.used().used).toBe(transfer.disclosure.bytes);
	});

	it('of the page after any change to the disk leaves no half project, and a new transfer finishes', async () => {
		const { service, project, transfer } = await readyToCopy();
		await agreeAndRun(transfer);
		const expected = await everythingIn(service.storage, project.id);
		let finished = false;
		let crashedAfter = 0;
		for (; !finished; crashedAfter++) {
			const fresh = await inFolder();
			const request = { project: project.id, from: service.place, to: fresh.place };
			const back = await prepared(request);
			Object.assign(fresh.disk, { changes: 0, changesUntilCrash: crashedAfter, tearsWrites: crashedAfter % 2 === 1 });
			finished = (await agreeAndRun(back)).status === 'verified';
			fresh.disk.changesUntilCrash = Number.POSITIVE_INFINITY;
			const later = fresh.reopened();
			const [summary] = accepted(await later.storage.projects());
			if (summary?.state === 'damaged') accepted(await later.storage.restoreProject(project.id));
			expect((await agreeAndRun(await prepared({ ...request, to: later }))).status).toBe('verified');
			expect(await everythingIn(later.storage, project.id)).toEqual(expected);
			expect(accepted(await later.storage.projects())).toHaveLength(1);
		}
		expect(crashedAfter).toBeGreaterThan(20);
	});

	it('gives the space of a transfer that never came back to the next one, or frees it after a day', async () => {
		const clock = { at: 0 };
		const { service, project, request } = await readyToCopy({ included: 100, now: () => clock.at });
		service.connection.interfere = ({ method }) => (method === 'finishPlacement' ? 'offline' : undefined);
		const abandoned = await prepared(request);
		expect(await agreeAndRun(abandoned)).toMatchObject({ copy: 'unknown' });
		const { bytes } = abandoned.disclosure;
		expect(service.used()).toMatchObject({ used: bytes, held: bytes });
		expect(refusalOf(await service.storage.openProject(project.id))).toBe('missing');
		clock.at = 86_400_001;
		accepted(await service.storage.createProject({ id: newProjectId(), name: 'Other' }));
		expect(service.used()).toMatchObject({ used: 0, held: 0 });
		service.connection.interfere = undefined;
		expect((await agreeAndRun(await prepared(request))).status).toBe('verified');
	});
});

describe('a conflict', () => {
	it('with a changed copy at the destination is refused and changes neither side', async () => {
		const { folder, service, project, transfer, request, before } = await readyToCopy();
		await agreeAndRun(transfer);
		await save(service.storage, project.plan, 'newer work');
		const there = service.files.contents();
		const taken = { status: 'refused', at: 'destination', reason: 'identity-taken' };
		expect(await agreeAndRun(transfer)).toEqual({ ...taken, copy: 'none' });
		expect(await prepareTransfer(request)).toEqual(taken);
		expect(service.files.contents()).toEqual(there);
		expect(folder.disk.contents()).toEqual(before);
	});

	it.each([
		['the name', (storage: WorkspaceStorage, { id }: { id: ProjectId }) => storage.renameProject(id, 'Other')],
		['a path', (storage: WorkspaceStorage, { plan }: { plan: DocumentRef }) => storage.moveDocument(plan, 'moved.md')],
		[
			'only the history',
			async (storage: WorkspaceStorage, { plan }: { plan: DocumentRef }) => {
				await save(storage, plan, 'other');
				await save(storage, plan, PLAN);
				return { status: 'done' as const, value: null };
			},
		],
	])('is seen when %s differs', async (_what, change) => {
		const { service, project, transfer, request } = await readyToCopy();
		await agreeAndRun(transfer);
		accepted<unknown>(await change(service.storage, project));
		expect(await prepareTransfer(request)).toMatchObject({ reason: 'identity-taken' });
	});

	it('with an equal copy is none: nothing is sent again', async () => {
		const { service, transfer, request } = await readyToCopy();
		await agreeAndRun(transfer);
		service.calls.length = 0;
		const again = await prepared(request);
		expect(again.disclosure.alreadyThere).toBe(true);
		service.account.setPlans([]);
		expect((await agreeAndRun(again)).status).toBe('verified');
		expect(service.calls.filter(({ method }) => /Placement|placeContent/.test(method))).toEqual([]);
	});

	it('between two pages that copy the same project leaves one complete copy', async () => {
		const { service, project, request } = await readyToCopy();
		const both = [await prepared(request), await prepared(request)];
		const outcomes = await Promise.all(both.map((transfer) => agreeAndRun(transfer)));
		expect(outcomes.some(({ status }) => status === 'verified')).toBe(true);
		for (const transfer of both) expect((await agreeAndRun(transfer)).status).toBe('verified');
		expect(accepted(await service.storage.projects())).toMatchObject([
			{ state: 'ready', id: project.id, name: 'Budget: 2027?' },
		]);
		expect(service.used()).toMatchObject({ used: both[0].disclosure.bytes, held: 0 });
	});
});

describe('a source that changes', () => {
	const changedAt = async (step: 'agreed' | 'copying' | 'listed') => {
		const context = await readyToCopy();
		const { folder, service, project, transfer } = context;
		const change = () => save(folder.storage, project.table, 'typed meanwhile');
		if (step === 'agreed') await change();
		let changed: Promise<unknown> | null = null;
		if (step === 'listed')
			service.connection.interfere = ({ method }) => {
				if (method === 'finishPlacement') changed ??= change();
				return undefined;
			};
		const onProgress = ({ step: at, done }: { step: string; done: number }) => {
			if (step === 'copying' && at === 'copying' && done === 3) changed ??= change();
		};
		const outcome = await agreeAndRun(transfer, { onProgress });
		await changed;
		return { ...context, outcome };
	};

	it.each(['agreed', 'copying'] as const)('once %s is not copied in the state nobody agreed to', async (step) => {
		const { service, project, outcome, request } = await changedAt(step);
		expect(outcome).toEqual({ status: 'source-changed', copy: 'none' });
		expect(refusalOf(await service.storage.openProject(project.id))).toBe('missing');
		expect(service.used()).toMatchObject({ used: 0, held: 0 });
		expect((await agreeAndRun(await prepared(request))).status).toBe('verified');
		expect(accepted(await service.storage.readDocument(project.table)).content).toBe('typed meanwhile');
	});

	it('while the copy is listed is never followed by a switch', async () => {
		const { service, project, outcome } = await changedAt('listed');
		expect(outcome).toEqual({ status: 'source-changed', copy: 'there' });
		expect(accepted(await service.storage.readDocument(project.table)).content).toBe('');
	});

	it('that cannot be reached any more ends the transfer and says which side it was', async () => {
		const { folder, service, transfer } = await readyToCopy();
		const onProgress = () => {
			folder.disk.permission = 'prompt';
		};
		expect(await agreeAndRun(transfer, { onProgress })).toEqual({
			status: 'refused',
			at: 'source',
			reason: 'access-lost',
			copy: 'none',
		});
		expect(service.used()).toMatchObject({ used: 0, held: 0 });
	});
});

describe('a destination that did not keep what it took', () => {
	it.each([
		['a document', /plan\.md$/, 'other text'],
		['a file that is no text any more', /table\.csv$/, new Uint8Array([0xff])],
		['an asset', /chart\.png$/, 'other pixels'],
		['an earlier revision', /history\/[^/]+\/[^/]+$/, 'other draft'],
	])('is found out by reading %s back', async (_what, path, content) => {
		const { folder, service, transfer, before } = await readyToCopy();
		service.files.onchange = () => {
			const target = service.files.under('projects/').find((file) => path.test(file));
			const listed = service.files.under('projects/').some((file) => /[^/]+\/[^/]+\/project\.json$/.test(file));
			if (!target || !listed || service.files.under('projects/').length < 7) return;
			service.files.onchange = null;
			service.files.put(target, content);
		};
		expect(await agreeAndRun(transfer)).toEqual({ status: 'not-verified', copy: 'there' });
		expect(folder.disk.contents()).toEqual(before);
	});

	it('is found out also where the storage itself does not compare an asset with its list', async () => {
		const { service, transfer } = await readyToCopy();
		service.place.storage.readAsset = async () => ({ status: 'done', value: new Uint8Array(PIXELS.length) });
		expect(await agreeAndRun(transfer)).toEqual({ status: 'not-verified', copy: 'there' });
	});

	it('is a service that refuses content other than announced', async () => {
		const { storage, connection } = await inService();
		const outline = {
			id: newProjectId(),
			name: 'Plans',
			documents: [{ id: newDocumentId(), path: 'a.md', content: { size: 1 }, sha256: 'a'.repeat(64) }],
			assets: [],
		};
		const ask = (method: ManagedCall['method'], ...input: unknown[]) =>
			connection.call({ request: crypto.randomUUID(), method, input });
		accepted(await ask('beginPlacement', 'p', outline));
		expect(refusalOf(await ask('placeContent', 'p', 'a'.repeat(64), new Uint8Array(1)))).toBe('damaged');
		expect(refusalOf(await ask('placeContent', 'p', 'b'.repeat(64), new Uint8Array(1)))).toBe('damaged');
		expect(refusalOf(await ask('placeContent', 'other', 'a'.repeat(64), new Uint8Array(1)))).toBe('missing');
		expect(refusalOf(await ask('finishPlacement', 'p'))).toBe('damaged');
		expect(accepted(await storage.projects())).toEqual([]);
	});
});

it('restores a backup into a service, which takes a whole project now', async () => {
	const { folder, service, project } = await readyToCopy();
	const backup = await createBackup({ storage: folder.storage });
	const opened = backup.status === 'created' && (await openBackup(backup.file));
	if (!opened || opened.status !== 'opened') throw new Error('no backup');
	const [{ project: whole }] = opened.backup.projects;
	expect(await restoreFromBackup({ project: whole, storage: service.storage })).toMatchObject({ status: 'restored' });
	expect((await everythingIn(service.storage, project.id)).texts['notes/plan.md']).toEqual([PLAN]);
});

it('puts no name, path or text into an outcome, and none into a request that only looks', async () => {
	const { service, transfer, request } = await readyToCopy();
	expect(inspect(service.calls, { depth: null })).not.toMatch(/Budget|plan|draft/);
	service.connection.interfere = ({ method }) => (method === 'finishPlacement' ? 'offline' : undefined);
	const outcomes = [await agreeAndRun(transfer)];
	service.connection.interfere = undefined;
	outcomes.push(await agreeAndRun(transfer));
	await save(service.storage, { project: request.project, document: transfer.disclosure.documents[0] }, 'other');
	outcomes.push(await agreeAndRun(transfer));
	expect(outcomes.map(({ status }) => status)).toEqual(['refused', 'verified', 'refused']);
	expect(inspect(outcomes, { depth: null })).not.toMatch(/Budget|Mine|Example|plan|draft|\.md/);
});
