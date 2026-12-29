import type { Component } from 'svelte';
import type { DocumentId } from '#lib/workspace/identity.ts';
import type { DocumentEnding } from '#lib/workspace/portable-path.ts';

/** What the document panel gives an editor. Saving, conflicts and recovery stay with the panel. */
export interface DocumentEditorProps {
	content: string;
	readonly: boolean;
	label: string;
	onedit: (content: string) => void;
	/** The document of the open project that a link in this one leads to. */
	documentAt: (target: string) => DocumentId | null;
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
};
