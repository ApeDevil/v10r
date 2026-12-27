import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { contentSha256 } from './file-storage.ts';
import type { WorkspaceId } from './identity.ts';
import { changesStorage, type ManagedCall, type ManagedService, type StorageMethod } from './managed-storage.ts';
import { createMemoryStorage, MemoryFiles, type MemoryStorageOptions } from './memory-storage.ts';
import type { ResourceAccount } from './resource-account.ts';
import { STORAGE_OPERATIONS, type StorageAnswer, type StorageOperation, type WorkspaceStorage } from './storage.ts';

/**
 * Nobody else can change a file in a service, so there is nothing to adopt, to forget or to put back. A whole project is
 * too much for one request.
 */
const NOT_IN_SERVICES: readonly StorageOperation[] = [
	'place-project',
	'adopt-document',
	'forget-missing-document',
	'check-document',
	'restore-document',
	'restore-project',
];
export const MANAGED_OPERATIONS = STORAGE_OPERATIONS.filter((operation) => !NOT_IN_SERVICES.includes(operation));

const DAY = 86_400_000;

export interface ManagedReferenceOptions extends Omit<MemoryStorageOptions, 'workspace' | 'fault' | 'operations'> {
	workspace: WorkspaceId;
	account: ResourceAccount;
	now?: () => number;
	rememberRequestsMs?: number;
}

interface RememberedRequest {
	at: number;
	fingerprint: string;
	answer: StorageAnswer<unknown>;
}

async function fingerprintOf({ method, input }: ManagedCall): Promise<string> {
	const parts = input.map((part) => (part instanceof Uint8Array ? contentSha256(part) : canonicalJson(part)));
	return contentSha256(new TextEncoder().encode(canonicalJson([method, ...(await Promise.all(parts))])));
}

/** Stands in for a service in tests and examples: one account's workspace in memory, with nothing sent or paid. */
export function createManagedReference(options: ManagedReferenceOptions): ManagedService {
	const { account, files = new MemoryFiles(), now = Date.now, rememberRequestsMs = DAY } = options;
	const remembered = new Map<string, RememberedRequest>();
	let growth = 0;
	let last: Promise<unknown> = Promise.resolve();

	const storage = createMemoryStorage({
		...options,
		files,
		operations: MANAGED_OPERATIONS,
		fault() {
			const admission = account.admitStoredGrowth(growth);
			if (admission === 'admitted') return null;
			return { when: 'before', reason: admission === 'exhausted' ? 'no-space' : 'failed' };
		},
	});
	account.recordStoredBytes(files.contentBytes());

	function oneAfterAnother<T>(work: () => Promise<T>): Promise<T> {
		const result = last.then(work);
		last = result.catch(() => {});
		return result;
	}

	async function growthOf(method: StorageMethod, input: readonly unknown[]): Promise<number> {
		const size = (text: string) => new TextEncoder().encode(text).length;
		if (method === 'addAsset') return (input as Parameters<WorkspaceStorage['addAsset']>)[2].length;
		if (method === 'createDocument') return size((input as Parameters<WorkspaceStorage['createDocument']>)[2]);
		if (method !== 'saveDocument') return 0;
		const [ref, content] = input as Parameters<WorkspaceStorage['saveDocument']>;
		const current = await storage.readDocument(ref);
		return size(content) - (current.status === 'done' ? size(current.value.content) : 0);
	}

	const carryOut = ({ method, input }: ManagedCall) =>
		(storage[method] as (...input: readonly unknown[]) => Promise<StorageAnswer<unknown>>)(...input);

	async function changeOnce(call: ManagedCall): Promise<StorageAnswer<unknown>> {
		for (const [request, { at }] of remembered) if (now() - at > rememberRequestsMs) remembered.delete(request);
		const fingerprint = await fingerprintOf(call);
		const known = remembered.get(call.request);
		if (known && known.fingerprint !== fingerprint) {
			return { status: 'refused', reason: 'failed', stored: 'unchanged' };
		}
		if (known) return known.answer;
		growth = await growthOf(call.method, call.input);
		const answer = await carryOut(call);
		account.recordStoredBytes(files.contentBytes());
		remembered.set(call.request, { at: now(), fingerprint, answer });
		return answer;
	}

	return {
		describe: async () => ({
			workspace: storage.workspace,
			capabilities: storage.capabilities,
			usage: account.usage(),
		}),
		usage: async () => account.usage(),
		call: async (sent) => {
			const call = structuredClone(sent);
			const answer = changesStorage(call.method) ? oneAfterAnother(() => changeOnce(call)) : carryOut(call);
			return structuredClone(await answer);
		},
	};
}
