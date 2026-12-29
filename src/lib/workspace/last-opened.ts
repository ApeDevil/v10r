import * as v from 'valibot';
import { decodeDocumentText } from './document-text.ts';
import { DocumentIdSchema, ProjectIdSchema, type WorkspaceId } from './identity.ts';
import { parseWorkspaceManifest } from './manifest.ts';
import { HELPER_FOLDER_NAME, WORKSPACE_MANIFEST_NAME, type WorkspaceFiles } from './workspace-files.ts';

const LAST_OPENED_PATH = `${HELPER_FOLDER_NAME}/last-opened.json`;
const MAX_LAST_OPENED = 20;
const MAX_BYTES = 100_000;

const LastOpenedSchema = v.strictObject({
	kind: v.literal('last-opened'),
	format: v.literal(1),
	project: ProjectIdSchema,
	documents: v.pipe(v.array(DocumentIdSchema), v.maxLength(MAX_LAST_OPENED)),
});
export type LastOpened = Omit<v.InferOutput<typeof LastOpenedSchema>, 'kind' | 'format'>;

async function textAt(files: WorkspaceFiles, path: string) {
	const file = await files.read(path, MAX_BYTES);
	return (file && decodeDocumentText(file.content)) ?? '';
}

/** Kept in the workspace and not in the browser. A folder that is another workspace by now, or refuses, is left alone. */
export async function noteLastOpened(
	files: WorkspaceFiles,
	workspace: WorkspaceId,
	{ project, documents }: LastOpened,
): Promise<void> {
	const note = { kind: 'last-opened', format: 1, project, documents: documents.slice(-MAX_LAST_OPENED) };
	try {
		await files.inTurn(async () => {
			const found = parseWorkspaceManifest(await textAt(files, WORKSPACE_MANIFEST_NAME));
			if (found.ok && found.manifest.id === workspace)
				await files.replace(LAST_OPENED_PATH, new TextEncoder().encode(JSON.stringify(note)));
		});
	} catch {
		return;
	}
}

/** Null when nothing was noted or the note cannot be read. */
export async function readLastOpened(files: WorkspaceFiles): Promise<LastOpened | null> {
	try {
		const { project, documents } = v.parse(LastOpenedSchema, JSON.parse(await textAt(files, LAST_OPENED_PATH)));
		return { project, documents };
	} catch {
		return null;
	}
}
