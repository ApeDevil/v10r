import { DocumentIndex } from './document-index.ts';
import type { DocumentId } from './identity.ts';

export interface IndexerRequest {
	id: number;
	ask: { open: number } | { add: DocumentId; text: string } | { search: string };
}
export interface IndexerAnswer {
	id: number;
	value: boolean | DocumentId[];
}

let index = new DocumentIndex(0);

function answer(ask: IndexerRequest['ask']): IndexerAnswer['value'] {
	if ('add' in ask) return index.add(ask.add, ask.text);
	if ('search' in ask) return index.search(ask.search);
	index = new DocumentIndex(ask.open);
	return true;
}

self.onmessage = ({ data }: MessageEvent<IndexerRequest>) =>
	self.postMessage({ id: data.id, value: answer(data.ask) } satisfies IndexerAnswer);
