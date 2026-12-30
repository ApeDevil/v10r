import { expect, it, vi } from 'vitest';
import { createDirectIndexer } from '#lib/workspace/document-indexer.ts';
import { newDocumentId, newProjectId } from '#lib/workspace/identity.ts';
import { accepted } from '#lib/workspace/storage-answers.fixture.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import { DocumentSearch } from './document-search.ts';

async function searched(texts: Record<string, string>) {
	const { storage } = createTabWorkspace();
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Notes' }));
	const ids: Record<string, ReturnType<typeof newDocumentId>> = {};
	for (const [name, text] of Object.entries(texts)) {
		ids[name] = newDocumentId();
		accepted(await storage.createDocument(project, { id: ids[name], path: `${name}.md` }, text));
	}
	const reading = vi.spyOn(storage, 'readDocument');
	const indexers = vi.fn(() => createDirectIndexer(1000));
	return { storage, project, ids, reading, indexers, search: new DocumentSearch(storage, project, indexers) };
}

it('reads every document once, however often it is asked', async () => {
	const { search, ids, reading } = await searched({ a: 'red apple', b: 'green apple' });
	expect(await Promise.all([search.find('apple'), search.find('red')])).toEqual([[ids.a, ids.b], [ids.a]]);
	search.expectChanges();
	expect(await search.find('green')).toEqual([ids.b]);
	expect(reading).toHaveBeenCalledTimes(2);
});

it('reads again only what was written since, and forgets what is gone', async () => {
	const { search, storage, project, ids, reading } = await searched({ a: 'red', b: 'green', c: 'blue' });
	await search.find('red');
	reading.mockClear();
	const read = accepted(await storage.readDocument({ project, document: ids.a }));
	accepted(await storage.saveDocument({ project, document: ids.a }, 'grey', read.revision));
	const gone = accepted(await storage.readDocument({ project, document: ids.b }));
	accepted(await storage.deleteDocument({ project, document: ids.b }, gone.revision));
	reading.mockClear();
	search.expectChanges();
	expect(await search.find('gr')).toEqual([ids.a]);
	expect(await search.find('red')).toEqual([]);
	expect(reading.mock.calls).toEqual([[{ project, document: ids.a }]]);
});

it('starts over after a search that did not finish, and ends when it is closed', async () => {
	const { search, storage, ids, indexers } = await searched({ a: 'red' });
	const marks = vi.spyOn(storage, 'documentMarks').mockRejectedValueOnce(new Error('gone'));
	expect(await search.find('red')).toBeNull();
	expect(await search.find('red')).toEqual([ids.a]);
	marks.mockRestore();
	search.close();
	expect(await search.find('red')).toBeNull();
	expect(indexers).toHaveBeenCalledTimes(1);
});
