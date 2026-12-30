import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { contentSha256, outlinedManifest } from './file-storage.ts';
import type { WorkspaceId } from './identity.ts';
import {
	changesStorage,
	type ManagedCall,
	type ManagedService,
	type ProjectPlacement,
	type ServiceMethod,
} from './managed-storage.ts';
import { createMemoryStorage, MemoryFiles, type MemoryStorageOptions } from './memory-storage.ts';
import type { ResourceAccount } from './resource-account.ts';
import {
	type PlacedContent,
	type ProjectOutline,
	STORAGE_OPERATIONS,
	type StorageAnswer,
	type StorageOperation,
	type StorageRefusalReason,
	type WorkspaceStorage,
} from './storage.ts';
import { WorkspaceFileProblem } from './workspace-files.ts';

/** Nobody else can change a file in a service, so there is nothing to adopt, to tell apart or to put back. It keeps no deleted files, because their space would have to be counted. */
const NOT_IN_SERVICES: readonly StorageOperation[] = [
	'separate-project',
	'keep-deleted',
	'adopt-document',
	'forget-missing-document',
	'find-moved',
	'adopt-asset',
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
	/** Also how long an unfinished placement keeps its space. */
	rememberRequestsMs?: number;
}

interface RememberedRequest {
	at: number;
	fingerprint: string;
	answer: StorageAnswer<unknown>;
}

interface ArrivingProject {
	at: number;
	outline: ProjectOutline;
	/** The documents and assets, as an account counts them. */
	bytes: number;
	/** By digest, null until the content arrived. */
	contents: Map<string, { size: number; bytes: Uint8Array | null }>;
}

const DONE: StorageAnswer<null> = { status: 'done', value: null };
const refused = (reason: StorageRefusalReason): StorageAnswer<never> => ({
	status: 'refused',
	reason,
	stored: 'unchanged',
});

const contentsOf = ({ documents, assets }: ProjectOutline): PlacedContent<Pick<Blob, 'size'>>[] => [
	...documents.flatMap((document) => [document, ...(document.earlier ?? [])]),
	...assets,
];

async function fingerprintOf({ method, input }: ManagedCall): Promise<string> {
	const parts = input.map((part) => (part instanceof Uint8Array ? contentSha256(part) : canonicalJson(part)));
	return contentSha256(new TextEncoder().encode(canonicalJson([method, ...(await Promise.all(parts))])));
}

/** Stands in for a service in tests and examples: one account's workspace in memory, with nothing sent or paid. */
export function createManagedReference(options: ManagedReferenceOptions): ManagedService {
	const { account, files = new MemoryFiles(), now = Date.now, rememberRequestsMs = DAY } = options;
	const remembered = new Map<string, RememberedRequest>();
	const arriving = new Map<string, ArrivingProject>();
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
	function countStored() {
		const held = [...arriving.values()].reduce((sum, { bytes }) => sum + bytes, 0);
		account.recordStoredBytes(files.contentBytes() + held, held);
	}
	countStored();

	const placing: ProjectPlacement = {
		async beginPlacement(placement, outline) {
			try {
				outlinedManifest(outline, storage.capabilities);
			} catch (error) {
				if (error instanceof WorkspaceFileProblem) return refused(error.reason);
				throw error;
			}
			const projects = await storage.projects();
			if (projects.status === 'refused') return projects;
			if (projects.value.some((summary) => 'id' in summary && summary.id === outline.id))
				return refused('identity-taken');
			const unfinished = [...arriving].find(([, project]) => project.outline.id === outline.id);
			const bytes = [...outline.documents, ...outline.assets].reduce((sum, { content }) => sum + content.size, 0);
			const admission = account.admitStoredGrowth(bytes - (unfinished?.[1].bytes ?? 0));
			if (admission !== 'admitted') return refused(admission === 'exhausted' ? 'no-space' : 'failed');
			if (unfinished) arriving.delete(unfinished[0]);
			const contents = new Map(
				contentsOf(outline).map(({ content, sha256 }) => [sha256, { size: content.size, bytes: null }]),
			);
			arriving.set(placement, { at: now(), outline, bytes, contents });
			return DONE;
		},

		async placeContent(placement, sha256, bytes) {
			const project = arriving.get(placement);
			if (!project) return refused('missing');
			const expected = project.contents.get(sha256);
			if (expected?.size !== bytes.length || (await contentSha256(bytes)) !== sha256) return refused('damaged');
			project.contents.set(sha256, { size: bytes.length, bytes });
			return DONE;
		},

		async finishPlacement(placement) {
			const project = arriving.get(placement);
			if (!project) return refused('missing');
			const { outline, contents } = project;
			const filled = <Part extends PlacedContent<Pick<Blob, 'size'>>>(part: Part) => ({
				...part,
				content: new Blob([contents.get(part.sha256)?.bytes?.slice() ?? '']),
			});
			const answer = await storage.placeProject({
				...outline,
				documents: outline.documents.map((document) => ({
					...filled(document),
					earlier: document.earlier?.map(filled),
				})),
				assets: outline.assets.map(filled),
			});
			if (answer.status === 'refused') return answer;
			arriving.delete(placement);
			return { status: 'done', value: outline.id };
		},

		async dropPlacement(placement) {
			arriving.delete(placement);
			return DONE;
		},
	};
	const service = { ...storage, ...placing };

	function oneAfterAnother<T>(work: () => Promise<T>): Promise<T> {
		const result = last.then(work);
		last = result.catch(() => {});
		return result;
	}

	async function growthOf(method: ServiceMethod, input: readonly unknown[]): Promise<number> {
		const size = (text: string) => new TextEncoder().encode(text).length;
		if (method === 'addAsset') return (input as Parameters<WorkspaceStorage['addAsset']>)[2].length;
		if (method === 'createDocument') return size((input as Parameters<WorkspaceStorage['createDocument']>)[2]);
		if (method !== 'saveDocument') return 0;
		const [ref, content] = input as Parameters<WorkspaceStorage['saveDocument']>;
		const current = await storage.readDocument(ref);
		return size(content) - (current.status === 'done' ? size(current.value.content) : 0);
	}

	const carryOut = ({ method, input }: ManagedCall) =>
		(service[method] as (...input: readonly unknown[]) => Promise<StorageAnswer<unknown>>)(...input);

	async function changeOnce(call: ManagedCall): Promise<StorageAnswer<unknown>> {
		for (const [request, { at }] of remembered) if (now() - at > rememberRequestsMs) remembered.delete(request);
		for (const [placement, { at }] of arriving) if (now() - at > rememberRequestsMs) arriving.delete(placement);
		const fingerprint = await fingerprintOf(call);
		const known = remembered.get(call.request);
		if (known && known.fingerprint !== fingerprint) {
			return { status: 'refused', reason: 'failed', stored: 'unchanged' };
		}
		if (known) return known.answer;
		growth = await growthOf(call.method, call.input);
		const answer = await carryOut(call);
		countStored();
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
