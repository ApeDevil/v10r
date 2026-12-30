import * as v from 'valibot';
import { type DocumentId, DocumentIdSchema } from './identity.ts';

const WORD = /[\p{L}\p{N}]+/gu;
const MAX_WORD_LENGTH = 64;

const IndexEntriesSchema = v.strictObject({
	documents: v.array(DocumentIdSchema),
	words: v.array(
		v.strictTuple([
			v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_WORD_LENGTH)),
			v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
		]),
	),
});
/** Each word with the positions of its documents in `documents`. */
export type IndexEntries = v.InferOutput<typeof IndexEntriesSchema>;

export function wordsOf(text: string): Set<string> {
	const words = new Set<string>();
	for (const [word] of text.normalize('NFKC').toLowerCase().matchAll(WORD)) words.add(word.slice(0, MAX_WORD_LENGTH));
	return words;
}

/** Holds words of private documents: it lives in memory and is never stored or logged. */
export class DocumentIndex {
	/** A removed document leaves its place empty, because the other positions stay. */
	private documents: (DocumentId | null)[] = [];
	private readonly positions = new Map<string, number[]>();
	private readonly maxWords: number;

	constructor(maxWords: number) {
		this.maxWords = maxWords;
	}

	remove(document: DocumentId) {
		const position = this.documents.indexOf(document);
		if (position < 0) return;
		this.documents[position] = null;
		for (const [word, positions] of this.positions) {
			const at = positions.indexOf(position);
			if (at < 0) continue;
			if (positions.length === 1) this.positions.delete(word);
			else positions.splice(at, 1);
		}
	}

	/** Takes the place of the text this document had. False, leaving the document out, when the document's new words do not fit. */
	add(document: DocumentId, text: string): boolean {
		this.remove(document);
		const words = wordsOf(text);
		let unseen = 0;
		for (const word of words) if (!this.positions.has(word)) unseen++;
		if (this.positions.size + unseen > this.maxWords) return false;
		const position = this.documents.push(document) - 1;
		for (const word of words) {
			const known = this.positions.get(word);
			if (known) known.push(position);
			else this.positions.set(word, [position]);
		}
		return true;
	}

	private documentsWith(beginning: string): Set<number> {
		const found = new Set<number>();
		for (const [word, positions] of this.positions)
			if (word.startsWith(beginning)) for (const at of positions) found.add(at);
		return found;
	}

	/** The documents in which, for every word asked for, a word begins like it. In the order they were added. */
	search(query: string): DocumentId[] {
		const [first, ...others] = [...wordsOf(query)].map((word) => this.documentsWith(word));
		if (!first) return [];
		return [...first]
			.filter((at) => others.every((found) => found.has(at)))
			.sort((a, b) => a - b)
			.flatMap((at) => this.documents[at] ?? []);
	}

	entries(): IndexEntries {
		const place = new Map<number, number>();
		const documents = this.documents.filter((document, at): document is DocumentId => {
			if (document !== null) place.set(at, place.size);
			return document !== null;
		});
		const placed = (positions: readonly number[]) => positions.flatMap((at) => place.get(at) ?? []);
		return { documents, words: [...this.positions].map(([word, positions]) => [word, placed(positions)]) };
	}

	/** Null for anything but a complete index of only the documents in `expected`. */
	static fromUntrusted(value: unknown, expected: ReadonlySet<DocumentId>, maxWords: number): DocumentIndex | null {
		const parsed = v.safeParse(IndexEntriesSchema, value);
		if (!parsed.success) return null;
		const { documents, words } = parsed.output;
		const named = new Set(documents);
		if (named.size !== documents.length || named.size !== expected.size) return null;
		if (documents.some((document) => !expected.has(document)) || words.length > maxWords) return null;
		const index = new DocumentIndex(maxWords);
		index.documents.push(...documents);
		for (const [word, positions] of words) {
			if (positions.some((at) => at >= documents.length) || index.positions.has(word)) return null;
			index.positions.set(word, positions);
		}
		return index;
	}
}
