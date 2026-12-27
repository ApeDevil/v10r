import type { WorkspaceId } from './identity.ts';
import type { ResourceUsage } from './resource-account.ts';
import type { StorageAnswer, StorageCapabilities, WorkspaceStorage } from './storage.ts';

export type StorageMethod = Exclude<keyof WorkspaceStorage, 'workspace' | 'capabilities'>;

const EFFECT: Readonly<Record<StorageMethod, 'reads' | 'writes'>> = {
	projects: 'reads',
	openProject: 'reads',
	createProject: 'writes',
	placeProject: 'writes',
	renameProject: 'writes',
	restoreProject: 'writes',
	readDocument: 'reads',
	createDocument: 'writes',
	saveDocument: 'writes',
	checkDocument: 'reads',
	restoreDocument: 'writes',
	moveDocument: 'writes',
	deleteDocument: 'writes',
	adoptDocument: 'writes',
	forgetMissingDocument: 'writes',
	readAsset: 'reads',
	addAsset: 'writes',
	deleteAsset: 'writes',
	earlierRevisions: 'reads',
	readRevision: 'reads',
	keepRecovery: 'writes',
	recoveryCopies: 'reads',
	dropRecovery: 'writes',
};
const STORAGE_METHODS = Object.keys(EFFECT) as StorageMethod[];

export const changesStorage = (method: StorageMethod) => EFFECT[method] === 'writes';

export interface ManagedCall {
	/** The same for every attempt of one call, so a service carries it out once however often it arrives. */
	request: string;
	method: StorageMethod;
	input: readonly unknown[];
}

export interface ManagedDescription {
	workspace: WorkspaceId;
	capabilities: StorageCapabilities;
	usage: ResourceUsage[];
}

/** What a page can ask a service that keeps a workspace. How it travels and who is signed in are settled below this. */
export interface ManagedService {
	describe(): Promise<ManagedDescription>;
	call(call: ManagedCall): Promise<StorageAnswer<unknown>>;
	usage(): Promise<ResourceUsage[]>;
}

/** Thrown by a transport that is certain nothing left the device. Any other error leaves open whether it arrived. */
export class RequestNotSentError extends Error {
	override readonly name = 'RequestNotSentError';
}

export interface ManagedStorage {
	storage: WorkspaceStorage;
	/** Numbers that cannot be read are `unknown`, never the last ones seen. */
	usage(): Promise<ResourceUsage[]>;
}

export interface ManagedStorageOptions {
	attempts?: number;
	/** Resolves when the next attempt may start. */
	waitBeforeRetry?: (attempt: number) => Promise<void>;
}

const waitLonger = (attempt: number) => new Promise<void>((resolve) => setTimeout(resolve, 500 * 2 ** attempt));

/** Rejects when the service cannot be reached: without it, nobody knows which workspace this is. */
export async function connectManagedStorage(
	service: ManagedService,
	{ attempts = 3, waitBeforeRetry = waitLonger }: ManagedStorageOptions = {},
): Promise<ManagedStorage> {
	const { workspace, capabilities, usage: described } = await service.describe();
	let lastUsage = described;

	async function send(method: StorageMethod, input: readonly unknown[]): Promise<StorageAnswer<unknown>> {
		const call: ManagedCall = { request: crypto.randomUUID(), method, input: structuredClone(input) };
		let mayHaveLanded = false;
		for (let attempt = 0; attempt < attempts; attempt++) {
			if (attempt > 0) await waitBeforeRetry(attempt - 1);
			try {
				const answer = await service.call(call);
				const lostAccess = answer.status === 'refused' && answer.reason === 'access-lost';
				return lostAccess && mayHaveLanded ? { ...answer, stored: 'unknown' } : answer;
			} catch (error) {
				if (!(error instanceof RequestNotSentError) && changesStorage(method)) mayHaveLanded = true;
			}
		}
		return { status: 'refused', reason: 'access-lost', stored: mayHaveLanded ? 'unknown' : 'unchanged' };
	}

	const methods = Object.fromEntries(
		STORAGE_METHODS.map((method) => [method, (...input: unknown[]) => send(method, input)]),
	) as unknown as Pick<WorkspaceStorage, StorageMethod>;

	return {
		storage: { workspace, capabilities, ...methods },
		async usage() {
			try {
				lastUsage = await service.usage();
				return lastUsage;
			} catch {
				return lastUsage.map((usage) => ({
					...usage,
					included: 'unknown',
					used: 'unknown',
					held: 'unknown',
					resetsAt: null,
				}));
			}
		},
	};
}
