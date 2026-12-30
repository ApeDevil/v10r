import { placedBytes } from './file-storage.ts';
import type { ProjectId, WorkspaceId } from './identity.ts';
import type { ResourceUsage } from './resource-account.ts';
import type {
	PlacingWatch,
	ProjectOutline,
	StorageAnswer,
	StorageCapabilities,
	StorageRefusal,
	StorageRefusalReason,
	WholeProject,
	WorkspaceStorage,
} from './storage.ts';

/** A whole project is too much for one request, so it arrives through `ProjectPlacement` instead. */
export type StorageMethod = Exclude<keyof WorkspaceStorage, 'workspace' | 'capabilities' | 'placeProject'>;

/**
 * One project on its way into a service, under an identity the page makes. Nothing of it is listed before
 * `finishPlacement`, and a service forgets one that is never finished.
 */
export interface ProjectPlacement {
	/** Checks the project and sets its space aside. Takes the place of an unfinished placement of the same project. */
	beginPlacement(placement: string, outline: ProjectOutline): Promise<StorageAnswer<null>>;
	/** Takes a content that the outline names by this digest. The same content is sent once. */
	placeContent(placement: string, sha256: string, content: Uint8Array): Promise<StorageAnswer<null>>;
	finishPlacement(placement: string): Promise<StorageAnswer<ProjectId>>;
	/** An unknown placement is fine. */
	dropPlacement(placement: string): Promise<StorageAnswer<null>>;
}
export type ServiceMethod = StorageMethod | keyof ProjectPlacement;

const EFFECT: Readonly<Record<ServiceMethod, 'reads' | 'writes'>> = {
	projects: 'reads',
	openProject: 'reads',
	measureProject: 'reads',
	documentMarks: 'reads',
	createProject: 'writes',
	renameProject: 'writes',
	separateProject: 'writes',
	restoreProject: 'writes',
	readDocument: 'reads',
	createDocument: 'writes',
	saveDocument: 'writes',
	checkDocument: 'reads',
	restoreDocument: 'writes',
	moveDocument: 'writes',
	deleteDocument: 'writes',
	deletedFiles: 'reads',
	undeleteDocument: 'writes',
	adoptDocument: 'writes',
	forgetMissingDocument: 'writes',
	findMoved: 'reads',
	readAsset: 'reads',
	addAsset: 'writes',
	moveAsset: 'writes',
	adoptAsset: 'writes',
	deleteAsset: 'writes',
	undeleteAsset: 'writes',
	earlierRevisions: 'reads',
	readRevision: 'reads',
	keepRecovery: 'writes',
	recoveryCopies: 'reads',
	dropRecovery: 'writes',
	beginPlacement: 'writes',
	placeContent: 'writes',
	finishPlacement: 'writes',
	dropPlacement: 'writes',
};
const SERVICE_METHODS = Object.keys(EFFECT) as ServiceMethod[];

export const changesStorage = (method: ServiceMethod) => EFFECT[method] === 'writes';

export interface ManagedCall {
	/** The same for every attempt of one call, so a service carries it out once however often it arrives. */
	request: string;
	method: ServiceMethod;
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

const refused = (reason: StorageRefusalReason): StorageRefusal => ({ status: 'refused', reason, stored: 'unchanged' });

function outlineOf({ id, name, documents, assets }: WholeProject): ProjectOutline {
	const outlined = ({ content, sha256 }: { content: { size: number }; sha256: string }) => ({
		content: { size: content.size },
		sha256,
	});
	return {
		id,
		name,
		documents: documents.map((document) => ({
			id: document.id,
			path: document.path,
			...outlined(document),
			earlier: document.earlier?.map(outlined) ?? [],
		})),
		assets: assets.map((asset) => ({ id: asset.id, path: asset.path, ...outlined(asset) })),
	};
}

/** Only the last request can leave open whether the project is there: before it, nothing is listed. */
async function placeInService(
	service: ProjectPlacement,
	whole: WholeProject,
	{ signal, onPlaced, beforeListing }: PlacingWatch,
): Promise<StorageAnswer<ProjectId | null>> {
	const placement = crypto.randomUUID();
	/** Without a connection the service forgets it by itself. */
	const giveUp = async <T extends StorageAnswer<null>>(answer: T): Promise<T> => {
		if (answer.status !== 'refused' || answer.reason !== 'access-lost') await service.dropPlacement(placement);
		return answer;
	};
	const cancelled: StorageAnswer<null> = { status: 'done', value: null };
	if (signal?.aborted) return cancelled;
	const begun = await service.beginPlacement(placement, outlineOf(whole));
	if (begun.status === 'refused') return refused(begun.reason);
	const sent = new Set<string>();
	let files = 0;
	for (const file of [...whole.documents, ...whole.assets]) {
		const earlier = 'earlier' in file ? (file.earlier ?? []) : [];
		for (const part of [...earlier, file]) {
			if (signal?.aborted) return giveUp(cancelled);
			if (sent.has(part.sha256)) continue;
			const content = await placedBytes(part);
			if (!content) return giveUp(refused('damaged'));
			const taken = await service.placeContent(placement, part.sha256, content);
			if (taken.status === 'refused') return giveUp(refused(taken.reason));
			sent.add(part.sha256);
		}
		onPlaced?.(++files);
	}
	if (signal?.aborted || (await beforeListing?.()) === false) return giveUp(cancelled);
	const finished = await service.finishPlacement(placement);
	if (finished.status === 'refused' && finished.stored === 'unchanged') return giveUp(refused(finished.reason));
	return finished;
}

/** Rejects when the service cannot be reached: without it, nobody knows which workspace this is. */
export async function connectManagedStorage(
	service: ManagedService,
	{ attempts = 3, waitBeforeRetry = waitLonger }: ManagedStorageOptions = {},
): Promise<ManagedStorage> {
	const { workspace, capabilities, usage: described } = await service.describe();
	let lastUsage = described;

	async function send(method: ServiceMethod, input: readonly unknown[]): Promise<StorageAnswer<unknown>> {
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
		SERVICE_METHODS.map((method) => [method, (...input: unknown[]) => send(method, input)]),
	) as unknown as Pick<WorkspaceStorage, StorageMethod> & ProjectPlacement;
	const { beginPlacement, placeContent, finishPlacement, dropPlacement, ...storageMethods } = methods;

	const placeProject: WorkspaceStorage['placeProject'] = async (whole, watch = {}) =>
		capabilities.operations.has('place-project')
			? placeInService({ beginPlacement, placeContent, finishPlacement, dropPlacement }, whole, watch)
			: refused('unsupported');

	return {
		storage: { workspace, capabilities, ...storageMethods, placeProject },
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
