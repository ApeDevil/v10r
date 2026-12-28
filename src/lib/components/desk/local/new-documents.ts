import * as m from '#lib/paraglide/messages.js';
import type { DocumentEnding } from '#lib/workspace/portable-path.ts';

export type NewDocument = 'markdown' | 'text' | 'sheet' | 'table' | 'record';

/** What a new document starts as. The texts are literals, so that no editor is loaded to create one. */
export const NEW_DOCUMENTS: Record<NewDocument, { baseName: () => string; ending: DocumentEnding; content: string }> = {
	markdown: { baseName: m.workspace_local_untitled, ending: '.md', content: '' },
	text: { baseName: m.workspace_local_untitled, ending: '.txt', content: '' },
	sheet: {
		baseName: m.workspace_local_sheet,
		ending: '.json',
		content: '{\n\t"kind": "desk-sheet",\n\t"format": 1,\n\t"cells": {}\n}\n',
	},
	table: { baseName: m.workspace_local_table, ending: '.csv', content: '' },
	record: {
		baseName: m.workspace_local_record,
		ending: '.json',
		content: '{\n\t"attributes": [],\n\t"format": 1,\n\t"removed": []\n}\n',
	},
};
