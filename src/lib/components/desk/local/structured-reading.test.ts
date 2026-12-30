import { describe, expect, it } from 'vitest';
import {
	type AttributeRecord,
	addAttribute,
	emptyAttributeRecord,
	serializeAttributeRecord,
	setAttributeValue,
} from '#lib/dynamic-attributes/index.ts';
import { documentPathProblem } from '#lib/workspace/portable-path.ts';
import { NEW_DOCUMENTS } from './new-documents.ts';
import { readStructured, recordEngine, recordText } from './structured-reading.ts';

function recordWith(label: string, value: string): AttributeRecord {
	const added = addAttribute(emptyAttributeRecord(), { kind: 'text', label }, recordEngine);
	if (!added.ok || !added.attributeId) throw new Error('refused');
	const set = setAttributeValue(added.record, added.attributeId, value, recordEngine);
	if (!set.ok) throw new Error('refused');
	return set.record;
}

describe('which editor a file gets', () => {
	it('opens each new document in its own editor, unchanged', () => {
		expect(readStructured('any.json', NEW_DOCUMENTS.sheet.content)).toMatchObject({ as: 'grid' });
		const sheet = readStructured('any.json', NEW_DOCUMENTS.sheet.content);
		expect(sheet.as === 'grid' && sheet.grid.toText()).toBe(NEW_DOCUMENTS.sheet.content);
		expect(readStructured('any.csv', NEW_DOCUMENTS.table.content)).toMatchObject({ as: 'grid' });
		const record = readStructured('any.json', NEW_DOCUMENTS.record.content);
		expect(record.as === 'record' && recordText(record.record)).toBe(NEW_DOCUMENTS.record.content);
	});

	it('gives new documents names a folder accepts', () => {
		for (const { baseName, ending } of Object.values(NEW_DOCUMENTS))
			expect(documentPathProblem(baseName() + ending)).toBeNull();
	});

	it.each([
		['', 'broken'],
		['{"kind":', 'broken'],
		['[1]', 'no-fit'],
		['{"name":"x"}', 'no-fit'],
		['{"kind":"desk-sheet","format":3,"cells":{}}', 'newer-format'],
		['{"kind":"desk-sheet","format":1,"cells":{"A1":{"v":12345678901234567890}}}', 'no-fit'],
		['{"kind":"desk-sheet","format":1,"cells":{"A1":{"v":1},"A1":{"v":2}}}', 'no-fit'],
		['{"kind":"desk-sheet","format":1,"cells":{},"charts":[]}', 'no-fit'],
		['{"format":2,"attributes":[],"removed":[]}', 'newer-format'],
		['{"format":1,"attributes":[],"removed":[],"note":"x"}', 'no-fit'],
	])('leaves %s as text', (content, reason) => {
		expect(readStructured('any.json', content)).toEqual({ as: 'text', reason });
	});
});

describe('a record file', () => {
	it('round-trips Unicode, and reads a record the account Desk exported', () => {
		const record = recordWith('Größe', '日本語 👩‍👩‍👧 "x"\u00A0');
		for (const text of [recordText(record), JSON.stringify(record, null, 2), serializeAttributeRecord(record)]) {
			const read = readStructured('any.json', text);
			expect(read).toEqual({ as: 'record', record });
			expect(read.as === 'record' && recordText(read.record)).toBe(recordText(record));
		}
	});

	it('keeps an attribute of a kind it does not know', () => {
		const record = recordWith('a', 'b');
		const foreign = {
			...record.attributes[0],
			id: `${record.attributes[0].id.slice(0, -1)}0`,
			kind: 'geo',
			value: { lat: 1.25 },
			config: {},
		};
		const text = JSON.stringify({ ...record, attributes: [...record.attributes.slice(1), foreign] });
		const read = readStructured('any.json', text);
		expect(read.as === 'record' && JSON.parse(recordText(read.record)).attributes).toEqual([foreign]);
	});
});
