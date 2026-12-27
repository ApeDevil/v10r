import * as v from 'valibot';

const IDENTITY = /^[a-z0-9](?:[a-z0-9-]{6,62})[a-z0-9]$/;

export const WorkspaceIdSchema = v.pipe(v.string(), v.regex(IDENTITY), v.brand('WorkspaceId'));
export const ProjectIdSchema = v.pipe(v.string(), v.regex(IDENTITY), v.brand('ProjectId'));
export const DocumentIdSchema = v.pipe(v.string(), v.regex(IDENTITY), v.brand('DocumentId'));
export const AssetIdSchema = v.pipe(v.string(), v.regex(IDENTITY), v.brand('AssetId'));
/** One open editor of one window. */
export const WriterIdSchema = v.pipe(v.string(), v.regex(IDENTITY), v.brand('WriterId'));

export type WorkspaceId = v.InferOutput<typeof WorkspaceIdSchema>;
export type ProjectId = v.InferOutput<typeof ProjectIdSchema>;
export type DocumentId = v.InferOutput<typeof DocumentIdSchema>;
export type AssetId = v.InferOutput<typeof AssetIdSchema>;
export type WriterId = v.InferOutput<typeof WriterIdSchema>;

export const newWorkspaceId = () => v.parse(WorkspaceIdSchema, crypto.randomUUID());
export const newProjectId = () => v.parse(ProjectIdSchema, crypto.randomUUID());
export const newDocumentId = () => v.parse(DocumentIdSchema, crypto.randomUUID());
export const newAssetId = () => v.parse(AssetIdSchema, crypto.randomUUID());
export const newWriterId = () => v.parse(WriterIdSchema, crypto.randomUUID());

/** Names one stored state of one document. Only the storage that issued it can read it; compare it, never parse it. */
export type RevisionToken = string & { readonly __revision: true };

export interface DocumentRef {
	project: ProjectId;
	document: DocumentId;
}
