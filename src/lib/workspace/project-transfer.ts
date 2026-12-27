import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { type RelativeLink, relativeLinks } from './document-links.ts';
import { encodeDocumentText } from './document-text.ts';
import { contentSha256 } from './file-storage.ts';
import { type AssetId, type DocumentId, type DocumentRef, newProjectId, type ProjectId } from './identity.ts';
import type { JobProgress } from './index-project.ts';
import type { AssetEntry } from './manifest.ts';
import { pathCollisionKey } from './portable-path.ts';
import {
	admitResources,
	type RemainingResource,
	type ResourceAllowance,
	remainingResource,
} from './resource-policy.ts';
import {
	countKeptRevisions,
	type PlacedContent,
	type PlacedDocument,
	type PlacedFile,
	type ProjectContents,
	type StorageAnswer,
	type StorageCapabilities,
	type StorageRefusalReason,
	type WholeProject,
	type WorkspaceStorage,
} from './storage.ts';

type ReadableStorage = Pick<
	WorkspaceStorage,
	'capabilities' | 'openProject' | 'readDocument' | 'readAsset' | 'earlierRevisions' | 'readRevision'
>;

interface TransferEnd {
	/** `service`: the project leaves the person's device, or comes from outside it. */
	kind: 'device' | 'service';
	/** How the person knows this place, such as the service that receives the project. */
	name: string;
}

/** Nothing here can change the project it is copied from. */
export interface TransferSource extends TransferEnd {
	storage: ReadableStorage & Pick<WorkspaceStorage, 'recoveryCopies'>;
}

export interface TransferDestination extends TransferEnd {
	storage: ReadableStorage & Pick<WorkspaceStorage, 'placeProject'>;
	/** Read again after consent. Use `UNKNOWN_DISK_SPACE` for a folder. */
	allowances: () => Promise<readonly ResourceAllowance[]>;
}

/** Browsers do not say how much room a chosen folder has. A full disk shows itself while copying, and nothing stays. */
export const UNKNOWN_DISK_SPACE: readonly ResourceAllowance[] = [
	{
		resource: 'storage-bytes',
		owner: 'person',
		included: 'unmetered',
		used: 'unknown',
		resetsAt: null,
		basis: 'measured',
	},
];

export interface FileNotCopied {
	id: DocumentId | AssetId;
	path: string;
	/** `too-large`: the destination does not take files of this size. */
	reason: 'missing' | 'damaged' | 'too-large';
}

/** Everything a person has to see before a project is copied. It holds paths, so it belongs on the page and in no log. */
export interface TransferDisclosure {
	/** New for every preparation, so a consent never covers another copy. */
	transfer: string;
	project: ProjectId;
	from: TransferEnd;
	/** With `lasting: 'tab'` the copy is gone when the page closes. */
	to: TransferEnd & { lasting: StorageCapabilities['lasting']; project: ProjectId; projectName: string };
	/** An equal copy is there already, so nothing is sent and the copy is only checked. */
	alreadyThere: boolean;
	documents: readonly DocumentId[];
	assets: readonly AssetId[];
	/** Of the documents and assets, as an allowance counts them. */
	bytes: number;
	earlierRevisions: { copied: number; bytes: number; notCopied: number };
	/** What the destination has left before the copy. */
	room: RemainingResource;
	filesNotCopied: readonly FileNotCopied[];
	/** Links that will find nothing in the copy. */
	brokenLinks: readonly { document: DocumentId; target: string }[];
	/** Files in the project's folder that belong to no project. They are never opened. */
	unlisted: number;
	/** Kept unsaved texts. They stay where they are. */
	unsavedTexts: number;
}

export interface TransferConsent {
	readonly disclosed: string;
}
export const consentToTransfer = (disclosure: TransferDisclosure): TransferConsent => ({
	disclosed: canonicalJson(disclosure),
});

export type TransferRefusalReason = StorageRefusalReason | 'allowance-exhausted' | 'allowance-unknown';

export interface TransferRefusal {
	status: 'refused';
	at: 'source' | 'destination';
	reason: TransferRefusalReason;
}

export type TransferOutcome = {
	/** `there` was not found complete by this run. `unknown`: running the transfer again finds out. */
	copy: 'none' | 'there' | 'unknown';
} & (
	| TransferRefusal
	/** The only answer after which a page may open the copy in place of the source. */
	| { status: 'verified'; project: ProjectId }
	/** The copy is there and is not what was sent. */
	| { status: 'not-verified' }
	/** Somebody changed the project meanwhile. A copy that is there has the earlier state. */
	| { status: 'source-changed' }
	| { status: 'not-agreed' }
	| { status: 'cancelled' }
);

export interface TransferProgress extends JobProgress {
	step: 'reading' | 'copying' | 'checking';
}

export interface TransferWatch {
	signal?: AbortSignal;
	onProgress?: (progress: TransferProgress) => void;
}

export interface PreparedTransfer {
	status: 'prepared';
	disclosure: TransferDisclosure;
	/** Can be called again after any outcome. It never makes a second copy. */
	run(consent: TransferConsent | null, watch?: TransferWatch): Promise<TransferOutcome>;
}

export type TransferPreparation = PreparedTransfer | TransferRefusal | { status: 'cancelled' };

export interface TransferRequest {
	project: ProjectId;
	from: TransferSource;
	to: TransferDestination;
	/** Copies it as another project with this name, beside one that is already there. */
	separateAs?: string;
}

class Refused extends Error {
	readonly at: TransferRefusal['at'];
	readonly reason: TransferRefusalReason;
	constructor(at: TransferRefusal['at'], reason: TransferRefusalReason) {
		super(reason);
		this.at = at;
		this.reason = reason;
	}
}

const refusalOf = ({ at, reason }: Refused): TransferRefusal => ({ status: 'refused', at, reason });

function acceptedFrom<T>(at: TransferRefusal['at'], answer: StorageAnswer<T>): T {
	if (answer.status === 'refused') throw new Refused(at, answer.reason);
	return answer.value;
}

/** Null when only this file cannot be read. Everything else ends the transfer. */
function readableFrom<T>(at: TransferRefusal['at'], answer: StorageAnswer<T>): T | null {
	if (answer.status === 'refused' && (answer.reason === 'missing' || answer.reason === 'damaged')) return null;
	return acceptedFrom(at, answer);
}

const isAbsent = (reason: StorageRefusalReason): reason is FileNotCopied['reason'] =>
	reason === 'missing' || reason === 'damaged' || reason === 'too-large';

function textBytes(text: string): Uint8Array<ArrayBuffer> {
	const bytes = encodeDocumentText(text);
	if (!bytes) throw new Refused('source', 'invalid-content');
	return bytes;
}

/** Remembers a content by its digest, and reads it again when it is copied. */
async function readLater(content: Uint8Array, read: () => Promise<Uint8Array>): Promise<PlacedContent> {
	return {
		sha256: await contentSha256(content),
		content: { size: content.length, arrayBuffer: async () => (await read()).slice().buffer as ArrayBuffer },
	};
}

type CopiedDocument = PlacedDocument & { earlier: readonly PlacedContent[] };

interface ReadProject {
	whole: Omit<WholeProject, 'documents'> & { documents: readonly CopiedDocument[] };
	contents: ProjectContents;
	/** What each listed document was when it was read. */
	states: ReadonlyMap<DocumentId, string>;
	filesNotCopied: FileNotCopied[];
	revisionsNotCopied: number;
	brokenLinks: { document: DocumentId; target: string }[];
}

const listOf = ({ name, documents, assets, missing }: ProjectContents) =>
	canonicalJson({ name, documents, assets, missing });

async function documentState(storage: ReadableStorage, ref: DocumentRef) {
	const answer = await storage.readDocument(ref);
	if (answer.status === 'refused' && !isAbsent(answer.reason)) throw new Refused('source', answer.reason);
	const state = answer.status === 'refused' ? `refused ${answer.reason}` : `at ${answer.value.revision}`;
	return { answer, state };
}

/** Reads all of the project once and keeps digests, not contents, so its size does not have to fit into memory. */
async function readSource(
	{ project, from, to, separateAs }: TransferRequest,
	{ signal, onProgress }: TransferWatch,
): Promise<ReadProject> {
	const { storage } = from;
	const limits = to.storage.capabilities;
	const contents = acceptedFrom('source', await storage.openProject(project));
	const total = contents.documents.length + contents.assets.length;
	const states = new Map<DocumentId, string>();
	const filesNotCopied: FileNotCopied[] = [];
	const documents: CopiedDocument[] = [];
	const assets: PlacedFile<AssetId>[] = [];
	const links: (RelativeLink & { document: DocumentId })[] = [];
	let revisionsNotCopied = 0;
	let done = 0;
	const step = () => {
		onProgress?.({ step: 'reading', done: ++done, total });
		signal?.throwIfAborted();
	};

	async function readEarlier(ref: DocumentRef): Promise<PlacedContent[]> {
		if (!storage.capabilities.operations.has('read-history')) return [];
		const listed = acceptedFrom('source', await storage.earlierRevisions(ref));
		const newestFirst: PlacedContent[] = [];
		for (const { revision } of listed) {
			const readText = async () => storage.readRevision(ref, revision);
			const text = readableFrom('source', await readText());
			const bytes = text === null ? null : textBytes(text);
			if (bytes && bytes.length <= limits.maxDocumentBytes)
				newestFirst.push(await readLater(bytes, async () => textBytes(acceptedFrom('source', await readText()))));
		}
		const kept = limits.operations.has('read-history')
			? countKeptRevisions(
					newestFirst.map(({ content }) => content.size),
					limits,
				)
			: 0;
		revisionsNotCopied += listed.length - kept;
		return newestFirst.slice(0, kept).reverse();
	}

	for (const { id, path } of contents.documents) {
		const ref = { project, document: id };
		const { answer, state } = await documentState(storage, ref);
		states.set(id, state);
		const bytes = answer.status === 'done' ? textBytes(answer.value.content) : null;
		if (answer.status === 'refused')
			filesNotCopied.push({ id, path, reason: answer.reason as FileNotCopied['reason'] });
		else if (bytes && bytes.length > limits.maxDocumentBytes) filesNotCopied.push({ id, path, reason: 'too-large' });
		else if (bytes) {
			const readAgain = async () => textBytes(acceptedFrom('source', await storage.readDocument(ref)).content);
			documents.push({ id, path, ...(await readLater(bytes, readAgain)), earlier: await readEarlier(ref) });
			for (const link of relativeLinks(path, answer.value.content)) links.push({ document: id, ...link });
		}
		step();
	}
	for (const { id, path } of contents.assets) {
		const answer = await storage.readAsset(project, id);
		if (answer.status === 'refused') {
			if (!isAbsent(answer.reason)) throw new Refused('source', answer.reason);
			filesNotCopied.push({ id, path, reason: answer.reason });
		} else if (answer.value.length > limits.maxAssetBytes) filesNotCopied.push({ id, path, reason: 'too-large' });
		else {
			const readAgain = async () => acceptedFrom('source', await storage.readAsset(project, id));
			assets.push({ id, path, ...(await readLater(answer.value, readAgain)) });
		}
		step();
	}
	const absent = new Set([...filesNotCopied.map(({ path }) => path), ...contents.unlisted].map(pathCollisionKey));
	const brokenLinks = links
		.filter(({ path }) => path === null || absent.has(pathCollisionKey(path)))
		.map(({ document, target }) => ({ document, target }));
	const identity =
		separateAs === undefined ? { id: contents.id, name: contents.name } : { id: newProjectId(), name: separateAs };
	return {
		whole: { ...identity, documents, assets },
		contents,
		states,
		filesNotCopied,
		revisionsNotCopied,
		brokenLinks,
	};
}

/** Read again from where the copy lies, not from what was sent there. */
async function compareCopy(
	{ storage }: TransferDestination,
	whole: ReadProject['whole'],
	{ signal, onProgress }: TransferWatch,
): Promise<'none' | 'equal' | 'different'> {
	const opened = await storage.openProject(whole.id);
	// A storage names a project of a newer format without saying which it is. Placing decides whether the identity is free.
	if (opened.status === 'refused' && (opened.reason === 'missing' || opened.reason === 'newer-format')) return 'none';
	if (opened.status === 'refused' && (opened.reason === 'damaged' || opened.reason === 'duplicate-project'))
		return 'different';
	const found = acceptedFrom('destination', opened);
	const expected = {
		name: whole.name,
		documents: whole.documents.map(({ id, path }) => ({ id, path })),
		assets: whole.assets.map(
			({ id, path, content, sha256 }): AssetEntry => ({ id, path, bytes: content.size, sha256 }),
		),
	};
	const listed = { name: found.name, documents: found.documents, assets: found.assets };
	if (found.missing.length > 0 || canonicalJson(listed) !== canonicalJson(expected)) return 'different';

	const total = whole.documents.length + whole.assets.length;
	let done = 0;
	const step = () => {
		onProgress?.({ step: 'checking', done: ++done, total });
		signal?.throwIfAborted();
	};
	const holds = async (text: string | null, { sha256 }: PlacedContent) => {
		const bytes = text === null ? null : encodeDocumentText(text);
		return bytes !== null && (await contentSha256(bytes)) === sha256;
	};
	for (const document of whole.documents) {
		const ref = { project: whole.id, document: document.id };
		const read = readableFrom('destination', await storage.readDocument(ref));
		if (!(await holds(read?.content ?? null, document))) return 'different';
		if (storage.capabilities.operations.has('read-history')) {
			const revisions = acceptedFrom('destination', await storage.earlierRevisions(ref)).reverse();
			if (revisions.length !== document.earlier.length) return 'different';
			for (const [age, { revision }] of revisions.entries()) {
				const text = readableFrom('destination', await storage.readRevision(ref, revision));
				if (!(await holds(text, document.earlier[age]))) return 'different';
			}
		}
		step();
	}
	for (const { id, sha256 } of whole.assets) {
		const content = readableFrom('destination', await storage.readAsset(whole.id, id));
		if (!content || (await contentSha256(content)) !== sha256) return 'different';
		step();
	}
	return 'equal';
}

async function sourceIsUnchanged({ project, from }: TransferRequest, { contents, states }: ReadProject) {
	if (listOf(acceptedFrom('source', await from.storage.openProject(project))) !== listOf(contents)) return false;
	for (const [document, state] of states)
		if ((await documentState(from.storage, { project, document })).state !== state) return false;
	return true;
}

/**
 * Reads the project, looks at the destination and says what a copy would hold. Changes nothing and sends no content.
 * Refuses with `identity-taken` where another state of the project is already there.
 */
export async function prepareTransfer(
	request: TransferRequest,
	watch: TransferWatch = {},
): Promise<TransferPreparation> {
	const { project, from, to } = request;
	try {
		watch.signal?.throwIfAborted();
		if (!to.storage.capabilities.operations.has('place-project')) throw new Refused('destination', 'unsupported');
		const read = await readSource(request, watch);
		const { whole, contents } = read;
		const existing = await compareCopy(to, whole, watch);
		if (existing === 'different') throw new Refused('destination', 'identity-taken');
		const recovery = from.storage.capabilities.operations.has('keep-recovery')
			? acceptedFrom('source', await from.storage.recoveryCopies(project))
			: { copies: [], damaged: 0 };
		const earlier = whole.documents.flatMap((document) => document.earlier);
		const sizeOf = (parts: readonly PlacedContent[]) => parts.reduce((sum, { content }) => sum + content.size, 0);
		const bytes = sizeOf(whole.documents) + sizeOf(whole.assets);
		const allowance = (await to.allowances()).find(({ resource }) => resource === 'storage-bytes');
		watch.signal?.throwIfAborted();
		const disclosure: TransferDisclosure = {
			transfer: crypto.randomUUID(),
			project,
			from: { kind: from.kind, name: from.name },
			to: {
				kind: to.kind,
				name: to.name,
				lasting: to.storage.capabilities.lasting,
				project: whole.id,
				projectName: whole.name,
			},
			alreadyThere: existing === 'equal',
			documents: whole.documents.map(({ id }) => id),
			assets: whole.assets.map(({ id }) => id),
			bytes,
			earlierRevisions: { copied: earlier.length, bytes: sizeOf(earlier), notCopied: read.revisionsNotCopied },
			room: allowance ? remainingResource(allowance) : { state: 'unknown' },
			filesNotCopied: read.filesNotCopied,
			brokenLinks: read.brokenLinks,
			unlisted: contents.unlisted.length,
			unsavedTexts: recovery.copies.length + recovery.damaged,
		};
		return {
			status: 'prepared',
			disclosure,
			run: async (consent, runWatch = {}) =>
				consent?.disclosed === consentToTransfer(disclosure).disclosed
					? copyAndVerify(request, read, bytes, runWatch)
					: { status: 'not-agreed', copy: 'none' },
		};
	} catch (error) {
		if (watch.signal?.aborted) return { status: 'cancelled' };
		if (error instanceof Refused) return refusalOf(error);
		throw error;
	}
}

async function copyAndVerify(
	request: TransferRequest,
	read: ReadProject,
	bytes: number,
	watch: TransferWatch,
): Promise<TransferOutcome> {
	const { to } = request;
	const { whole } = read;
	const { signal, onProgress } = watch;
	const total = whole.documents.length + whole.assets.length;
	let copy: TransferOutcome['copy'] = 'none';

	/** Null once the project is at the destination. */
	async function place(): Promise<TransferOutcome | null> {
		const admission = admitResources(await to.allowances(), [{ resource: 'storage-bytes', amount: bytes }]);
		if (admission !== 'admitted') throw new Refused('destination', `allowance-${admission}`);
		let sourceProblem: Refused | null = null;
		let changed = false;
		const watched = ({ content, sha256 }: PlacedContent): PlacedContent => ({
			sha256,
			content: {
				size: content.size,
				async arrayBuffer() {
					try {
						const found = await content.arrayBuffer();
						changed ||= (await contentSha256(new Uint8Array(found))) !== sha256;
						return found;
					} catch (error) {
						if (error instanceof Refused && !isAbsent(error.reason as StorageRefusalReason)) sourceProblem = error;
						else changed = true;
						throw error;
					}
				},
			},
		});
		const answer = await to.storage.placeProject(
			{
				...whole,
				documents: whole.documents.map((document) => ({
					...document,
					...watched(document),
					earlier: document.earlier.map(watched),
				})),
				assets: whole.assets.map((asset) => ({ ...asset, ...watched(asset) })),
			},
			{
				signal,
				onPlaced: (done) => onProgress?.({ step: 'copying', done, total }),
				async beforeListing() {
					try {
						changed ||= !(await sourceIsUnchanged(request, read));
					} catch (error) {
						if (!(error instanceof Refused)) throw error;
						sourceProblem = error;
					}
					return !changed && !sourceProblem;
				},
			},
		);
		if (answer.status === 'refused' && answer.stored === 'unknown') copy = 'unknown';
		if (sourceProblem) throw sourceProblem;
		if (changed) return { status: 'source-changed', copy };
		if (answer.status === 'refused') throw new Refused('destination', answer.reason);
		if (answer.value === null) return { status: 'cancelled', copy };
		copy = 'there';
		return null;
	}

	try {
		signal?.throwIfAborted();
		let found = await compareCopy(to, whole, watch);
		if (found === 'different') throw new Refused('destination', 'identity-taken');
		if (found === 'equal') copy = 'there';
		else {
			const ended = await place();
			if (ended) return ended;
			found = await compareCopy(to, whole, watch);
			if (found === 'none') copy = 'none';
			if (found !== 'equal') return { status: 'not-verified', copy };
		}
		if (!(await sourceIsUnchanged(request, read))) return { status: 'source-changed', copy };
		return { status: 'verified', copy, project: whole.id };
	} catch (error) {
		if (signal?.aborted) return { status: 'cancelled', copy };
		if (error instanceof Refused) return { ...refusalOf(error), copy };
		throw error;
	}
}
