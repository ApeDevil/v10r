import { currentEditor, joinCells } from './current-editor.svelte.ts';
import { incrementalEditor } from './incremental-editor.svelte.ts';
import { minimalEditor } from './minimal-editor.svelte.ts';

export const EDITORS = {
	current: currentEditor(),
	'current, joining cells': currentEditor(joinCells),
	minimal: minimalEditor,
	incremental: incrementalEditor(),
	'incremental, whole saves': incrementalEditor('whole sheet'),
};

export type EditorName = keyof typeof EDITORS;
