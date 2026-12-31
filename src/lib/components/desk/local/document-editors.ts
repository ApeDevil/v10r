import type { Component } from 'svelte';
import type { AssetId, DocumentId } from '#lib/workspace/identity.ts';
import type { DocumentEnding } from '#lib/workspace/portable-path.ts';

/** What the document panel gives an editor. Saving, conflicts and recovery stay with the panel. */
export interface DocumentEditorProps {
	content: string;
	readonly: boolean;
	label: string;
	onedit: (content: string) => void;
	/** The document of the open project that a link in this one leads to. */
	documentAt: (target: string) => DocumentId | null;
	/** The picture of the open project that this one shows at a target. */
	pictureAt: (target: string) => AssetId | null;
	readPicture: (picture: AssetId) => Promise<Blob | null>;
	/** Takes dropped or pasted files into the project, and answers the text that shows its pictures. */
	takeFiles: (transfer: DataTransfer) => Promise<string>;
	onopen: (document: DocumentId) => void;
	/** The person wants to see how a Markdown text looks when it is drawn. */
	previewing: boolean;
}

/** Which editor opens which ending, loaded when it is first needed. An ending without one opens as plain text. */
export const DOCUMENT_EDITORS: Partial<
	Record<DocumentEnding, () => Promise<{ default: Component<DocumentEditorProps> }>>
> = {
	'.csv': () => import('./StructuredEditor.svelte'),
	'.json': () => import('./StructuredEditor.svelte'),
	'.md': () => import('./MarkdownEditor.svelte'),
	'.txt': () => import('./WrittenText.svelte'),
};
