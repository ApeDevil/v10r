import { expect, it } from 'vitest';
import { DocumentIndex } from './document-index.ts';
import { newDocumentId } from './identity.ts';

const [first, second, stranger] = [newDocumentId(), newDocumentId(), newDocumentId()];
const both = new Set([first, second]);

function filled(maxWords = 100) {
	const index = new DocumentIndex(maxWords);
	index.add(first, 'Budget for the Café, budget 2027');
	index.add(second, 'Бюджет café');
	return index;
}

it.each([
	['cafe\u0301', [first, second]],
	['BUDGET café', [first]],
	['бюджет', [second]],
	['budg', [first]],
	['bud caf', [first]],
	['udget', []],
	['constructor', []],
	[' … ', []],
])('finds the documents that hold words beginning like "%s"', (query, found) => {
	expect(filled().search(query)).toEqual(found);
});

it('leaves out a document whose words do not fit, whole, and still takes one that does', () => {
	const index = new DocumentIndex(3);
	expect(index.add(first, 'one two')).toBe(true);
	expect(index.add(second, 'one three four')).toBe(false);
	expect(index.search('one')).toEqual([first]);
	expect(index.search('three')).toEqual([]);
	expect(index.add(second, 'two three')).toBe(true);
});

it('finds the same after its entries were carried elsewhere', () => {
	const entries = JSON.parse(JSON.stringify(filled().entries()));
	expect(DocumentIndex.fromUntrusted(entries, both, 100)?.search('café')).toEqual([first, second]);
});

it.each([
	['not an index', 'nonsense'],
	['a document nobody sent', { documents: [first, stranger], words: [] }],
	['a document twice', { documents: [first, first], words: [] }],
	['only a part of the documents', { documents: [first], words: [] }],
	['a position without a document', { documents: [first, second], words: [['one', [2]]] }],
	[
		'a word twice',
		{
			documents: [first, second],
			words: [
				['one', [0]],
				['one', [1]],
			],
		},
	],
	[
		'too many words',
		{
			documents: [first, second],
			words: [
				['one', [0]],
				['two', [1]],
				['three', [1]],
			],
		},
	],
	['an unknown field', { documents: [first, second], words: [], note: 'x' }],
])('refuses an answer with %s', (_, answer) => {
	expect(DocumentIndex.fromUntrusted(answer, both, 2)).toBeNull();
});

it('forgets the words a document had before, and a document that is gone', () => {
	const index = new DocumentIndex(3);
	index.add(first, 'one two');
	index.add(second, 'one three');
	expect(index.add(first, 'one four five')).toBe(false);
	expect([index.search('two'), index.search('one')]).toEqual([[], [second]]);
	expect(index.add(first, 'four')).toBe(true);
	index.remove(second);
	expect([index.search('one'), index.search('four')]).toEqual([[], [first]]);
	expect(index.entries()).toEqual({ documents: [first], words: [['four', [0]]] });
});
