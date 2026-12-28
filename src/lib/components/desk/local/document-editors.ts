import type { Component } from 'svelte';
import type { DocumentEnding } from '#lib/workspace/portable-path.ts';

/** What the document panel gives an editor. Saving, conflicts and recovery stay with the panel. */
export interface DocumentEditorProps {
	content: string;
	readonly: boolean;
	/** The document's name in its folder. */
	name: string;
	onedit: (content: string) => void;
}

/** Which editor opens which ending, loaded when it is first needed. An ending without one opens as plain text. */
export const DOCUMENT_EDITORS: Partial<
	Record<DocumentEnding, () => Promise<{ default: Component<DocumentEditorProps> }>>
> = {
	'.csv': () => import('./StructuredEditor.svelte'),
	'.json': () => import('./StructuredEditor.svelte'),
};
