import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createBackup } from '../../src/lib/workspace/create-backup.ts';
import { decodeDocumentText } from '../../src/lib/workspace/document-text.ts';
import { consentTo, type ExecutionPolicy, type RemoteDisclosure } from '../../src/lib/workspace/execution-policy.ts';
import { createFileStorage } from '../../src/lib/workspace/file-storage.ts';
import {
	type DocumentId,
	newDocumentId,
	newProjectId,
	newWorkspaceId,
	type ProjectId,
	type WorkspaceId,
} from '../../src/lib/workspace/identity.ts';
import { manifestText, parseWorkspaceManifest, WORKSPACE_FORMAT } from '../../src/lib/workspace/manifest.ts';
import { type RemoteOutcome, type RemoteService, runRemotely } from '../../src/lib/workspace/remote-run.ts';
import type { ResourceAllowance } from '../../src/lib/workspace/resource-policy.ts';
import { beginSave, editDocument, openedDocument, saveStatus, settleSave } from '../../src/lib/workspace/save-state.ts';
import { STORAGE_OPERATIONS, type StorageAnswer, type WorkspaceStorage } from '../../src/lib/workspace/storage.ts';
import { WORKSPACE_MANIFEST_NAME, type WorkspaceFiles } from '../../src/lib/workspace/workspace-files.ts';
import { createDiskFiles } from './disk-files.ts';

export const storageOn = (files: WorkspaceFiles, workspace: WorkspaceId) =>
	createFileStorage({
		files,
		workspace,
		capabilities: {
			operations: new Set(STORAGE_OPERATIONS),
			lasting: 'stored',
			replacement: 'atomic',
			staleWriters: 'checked',
			maxDocumentBytes: 1_000_000,
			maxAssetBytes: 10_000_000,
			historyRevisions: 5,
			historyBytes: 5_000_000,
			historyApartMs: 0,
		},
	});

export interface Notebook {
	storage: WorkspaceStorage;
	project: ProjectId;
}

function confirmed<T>(answer: StorageAnswer<T>): T {
	if (answer.status === 'refused') throw new Error(answer.reason);
	return answer.value;
}

/** Opens the workspace in the folder, or makes one where the folder is empty. Any other folder is left alone. */
export async function openNotebook(folder: string): Promise<Notebook> {
	await mkdir(folder, { recursive: true });
	const files = createDiskFiles(folder);
	const found = await files.read(WORKSPACE_MANIFEST_NAME, 10_000);
	let workspace = newWorkspaceId();
	if (found) {
		const parsed = parseWorkspaceManifest(decodeDocumentText(found.content) ?? '');
		if (!parsed.ok) throw new Error(parsed.problem);
		workspace = parsed.manifest.id;
	} else {
		if ((await readdir(folder)).length > 0) throw new Error('not-empty');
		const manifest = manifestText({ kind: 'portable-workspace', format: WORKSPACE_FORMAT, id: workspace });
		await files.create(WORKSPACE_MANIFEST_NAME, new TextEncoder().encode(manifest));
	}
	const storage = storageOn(files, workspace);
	const ready = confirmed(await storage.projects()).find((summary) => summary.state === 'ready');
	if (ready?.state === 'ready') return { storage, project: ready.id };
	const project = newProjectId();
	confirmed(await storage.createProject({ id: project, name: 'Field notes' }));
	return { storage, project };
}

export async function listNotes({ storage, project }: Notebook) {
	return confirmed(await storage.openProject(project)).documents;
}

/** Adds a line to a note, or starts it, and says about it only what the storage confirmed. */
export async function addLine({ storage, project }: Notebook, path: string, line: string) {
	const known = (await listNotes({ storage, project })).find((note) => note.path === path);
	if (!known) {
		const created = await storage.createDocument(project, { id: newDocumentId(), path }, `${line}\n`);
		return created.status === 'done' ? 'saved' : created.reason;
	}
	const ref = { project, document: known.id };
	const opened = openedDocument(confirmed(await storage.readDocument(ref)), storage.capabilities.lasting);
	const sending = beginSave(editDocument(opened, `${opened.content}${line}\n`));
	if (!sending) return saveStatus(opened);
	return saveStatus(settleSave(sending, await storage.saveDocument(ref, sending.content, sending.revision)));
}

export async function backUp({ storage }: Notebook, target: string) {
	const backup = await createBackup({ storage });
	if (backup.status !== 'created') return backup.status;
	await writeFile(target, new Uint8Array(await backup.file.arrayBuffer()), { flag: 'wx' });
	return backup.leftOut.length === 0 ? 'complete' : 'incomplete';
}

export interface WordCounting {
	policy: ExecutionPolicy;
	allowances: () => readonly ResourceAllowance[];
	service: RemoteService;
	agrees: (disclosure: RemoteDisclosure) => Promise<boolean>;
}

const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length;

async function noteTexts({ storage, project }: Notebook) {
	const texts: { id: DocumentId; text: string }[] = [];
	for (const { id } of await listNotes({ storage, project }))
		texts.push({ id, text: confirmed(await storage.readDocument({ project, document: id })).content });
	return texts;
}

export const countWords = async (notebook: Notebook) =>
	(await noteTexts(notebook)).reduce((words, { text }) => words + wordsIn(text), 0);

/** The same count on a service the person chose. It never starts because the local count failed, or the other way round. */
export async function countWordsRemotely(notebook: Notebook, counting: WordCounting): Promise<RemoteOutcome<number>> {
	return runRemotely({
		job: 'count-words',
		project: notebook.project,
		documents: await noteTexts(notebook),
		service: counting.service,
		circumstances: async () => ({ policy: counting.policy, online: true, allowances: counting.allowances() }),
		askConsent: async (disclosure) => ((await counting.agrees(disclosure)) ? consentTo(disclosure) : null),
		readAnswer: (answer) => (typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 ? answer : null),
		signal: new AbortController().signal,
	});
}

async function run([folder, command, ...words]: string[]): Promise<string> {
	if (!folder || !command) return 'field-notes <folder> add <note.md> <words…> | list | count | backup <file>';
	const notebook = await openNotebook(folder);
	if (command === 'add') return addLine(notebook, words[0], words.slice(1).join(' '));
	if (command === 'list') return (await listNotes(notebook)).map(({ path }) => path).join('\n');
	if (command === 'count') return String(await countWords(notebook));
	if (command === 'backup') return backUp(notebook, words[0]);
	return 'unknown command';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	console.log(await run(process.argv.slice(2)));
