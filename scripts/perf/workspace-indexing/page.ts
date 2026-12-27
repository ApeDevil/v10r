import { DocumentIndex } from '#lib/workspace/document-index.ts';
import { createDirectIndexer, createWorkerIndexer, type DocumentIndexer } from '#lib/workspace/document-indexer.ts';
import {
	consentTo,
	type ExecutionPolicy,
	type RemoteConsent,
	type RemoteDisclosure,
} from '#lib/workspace/execution-policy.ts';
import type { RevisionToken } from '#lib/workspace/identity.ts';
import { type DocumentId, newDocumentId, newProjectId } from '#lib/workspace/identity.ts';
import { indexProject, type JobProgress, MAX_INDEX_WORDS, type ProjectIndexing } from '#lib/workspace/index-project.ts';
import { runRemotely } from '#lib/workspace/remote-run.ts';
import type { ResourceAllowance } from '#lib/workspace/resource-policy.ts';
import { SimulatedRemote } from '#lib/workspace/simulated-remote.ts';
import { nextTask } from '../compute-location/next-task.ts';
import { fixtureDocuments, RARE_WORD, type WorkspaceKind } from '../workspace-storage/fixtures.ts';

export type IndexingPlace = 'page' | 'worker';
export interface LabCircumstances {
	policy: ExecutionPolicy;
	allowances: ResourceAllowance[];
}

const project = newProjectId();
const texts = new Map<DocumentId, { path: string; bytes: Uint8Array }>();
let ready: DocumentIndexer | null = null;

/** Every read ends in a later task and decodes bytes, as reading from a folder does. */
const storage: ProjectIndexing['storage'] = {
	openProject: async () => ({
		status: 'done',
		value: {
			id: project,
			name: 'Fixture',
			documents: [...texts].map(([id, { path }]) => ({ id, path })),
			assets: [],
			missing: [],
			unlisted: [],
		},
	}),
	async readDocument({ document }) {
		await nextTask();
		const content = new TextDecoder().decode(texts.get(document)?.bytes);
		return { status: 'done', value: { content, revision: '1' as RevisionToken } };
	},
};

const createIndexer = (place: IndexingPlace) =>
	(place === 'page' ? createDirectIndexer : createWorkerIndexer)(MAX_INDEX_WORDS);

function watchPage() {
	let last = performance.now();
	let longest = 0;
	const beat = () => {
		const now = performance.now();
		longest = Math.max(longest, now - last);
		last = now;
	};
	const timer = setInterval(beat, 1);
	return () => {
		beat();
		clearInterval(timer);
		return Math.max(0, longest - 4);
	};
}

function askOnScreen(disclosure: RemoteDisclosure): Promise<RemoteConsent | null> {
	const dialog = document.querySelector('dialog') as HTMLDialogElement;
	const amounts = disclosure.estimates.map(({ resource, amount }) => `${amount} ${resource}`).join(', ');
	const facts = {
		'Goes to': disclosure.recipient,
		'What leaves this device': `the text of ${disclosure.sends.documents.length} documents, ${disclosure.sends.bytes} bytes`,
		'Estimated use (example figures)': amounts,
	};
	(dialog.querySelector('dl') as HTMLElement).replaceChildren(
		...Object.entries(facts).flatMap(([term, fact]) => {
			const [dt, dd] = [document.createElement('dt'), document.createElement('dd')];
			dt.textContent = term;
			dd.textContent = fact;
			return [dt, dd];
		}),
	);
	dialog.returnValue = '';
	dialog.showModal();
	return new Promise((resolve) => {
		dialog.onclose = () => resolve(dialog.returnValue === 'send' ? consentTo(disclosure) : null);
	});
}

const lab = {
	lay(kind: WorkspaceKind) {
		texts.clear();
		for (const { path, text } of fixtureDocuments(kind))
			texts.set(newDocumentId(), { path, bytes: new TextEncoder().encode(text) });
		return texts.size;
	},
	async index(place: IndexingPlace) {
		const seen: JobProgress[] = [];
		const watched = watchPage();
		const started = performance.now();
		const indexer = createIndexer(place);
		const outcome = await indexProject({
			storage,
			project,
			indexer,
			signal: new AbortController().signal,
			onProgress: (progress) => seen.push(progress),
		});
		const ms = performance.now() - started;
		const blockedMs = watched();
		const found = (await indexer.search(RARE_WORD)).length;
		indexer.close();
		return { ms, blockedMs, found, outcome, progress: seen.length };
	},
	/** A person wants it gone `after` ms into the job: how long until the page could act on that, and until it had ended? */
	async cancelled(place: IndexingPlace, after: number) {
		const cancel = new AbortController();
		const wanted = performance.now() + after;
		const click = new Promise<number>((resolve) =>
			setTimeout(() => {
				cancel.abort();
				resolve(performance.now());
			}, after),
		);
		const outcome = await indexProject({ storage, project, indexer: createIndexer(place), signal: cancel.signal });
		const endedMs = performance.now() - wanted;
		return { status: outcome.status, noticedMs: (await click) - wanted, endedMs };
	},
	/** Loads the worker ahead, so that the job itself can be watched without a connection. */
	async startWorker() {
		ready = createIndexer('worker');
		await ready.search('');
	},
	async indexWithStartedWorker() {
		if (!ready) throw new Error('no worker was started');
		const outcome = await indexProject({ storage, project, indexer: ready, signal: new AbortController().signal });
		return { outcome, found: (await ready.search(RARE_WORD)).length };
	},
	async indexRemotely({ policy, allowances }: LabCircumstances) {
		const documents = [...texts].map(([id, { bytes }]) => ({ id, text: new TextDecoder().decode(bytes) }));
		const estimates = new SimulatedRemote({ included: { 'transfer-bytes': 0, 'compute-seconds': 0 } });
		const outcome = await runRemotely({
			job: 'index-documents',
			project,
			documents,
			service: {
				recipient: estimates.recipient,
				estimate: (job, bytes) => estimates.estimate(job, bytes),
				async send(request, signal) {
					const response = await fetch('/remote', { method: 'POST', body: request, signal });
					if (!response.ok) throw new Error(`answered ${response.status}`);
					return response.json();
				},
			},
			circumstances: async () => ({ policy, allowances, online: navigator.onLine }),
			askConsent: askOnScreen,
			readAnswer: (answer) => DocumentIndex.fromUntrusted(answer, new Set(texts.keys()), MAX_INDEX_WORDS),
			signal: new AbortController().signal,
		});
		return outcome.status === 'finished'
			? { status: outcome.status, found: outcome.value.search(RARE_WORD).length }
			: outcome;
	},
};

export type IndexingLab = typeof lab;
Object.assign(globalThis, { lab });
