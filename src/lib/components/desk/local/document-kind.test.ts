import { describe, expect, it } from 'vitest';
import { kindOf, shownName } from './document-kind.ts';
import { NEW_DOCUMENTS } from './new-documents.ts';

describe('the kind of a document', () => {
	it('knows the spreadsheets and records that are created here', () => {
		expect(kindOf('Sheet.json', NEW_DOCUMENTS.sheet.content)).toBe('sheet');
		expect(kindOf('Record.JSON', NEW_DOCUMENTS.record.content)).toBe('record');
	});

	it('leaves every other file its own name', () => {
		expect(kindOf('data.json', '{"a": 1}')).toBeNull();
		expect(kindOf('broken.json', '{')).toBeNull();
		expect(kindOf('null.json', 'null')).toBeNull();
		expect(kindOf('notes.md', NEW_DOCUMENTS.sheet.content)).toBeNull();
		expect(shownName('a/data.json', undefined)).toBe('data.json');
		expect(shownName('a/Budget.json', 'sheet')).toBe('Budget');
	});
});
