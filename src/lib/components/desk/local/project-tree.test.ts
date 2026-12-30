import { describe, expect, it } from 'vitest';
import type { AssetId, DocumentId, ProjectId } from '#lib/workspace/identity.ts';
import {
	adoptabilityOf,
	foldersOf,
	freeDocumentPath,
	freeFolderPath,
	freePathLike,
	type ProjectTree,
	planFileMove,
	planFolderMove,
	typedName,
	visibleUnlisted,
} from './project-tree.ts';

const id = (path: string) => `document-${path.replaceAll(/[^a-z]/g, '-')}` as DocumentId;

const tree = (
	documents: string[],
	{ assets = [], unlisted = [], missing = [], emptyFolders = [] }: Partial<Record<string, string[]>> = {},
): ProjectTree => ({
	contents: {
		id: 'project-one' as ProjectId,
		name: 'One',
		documents: documents.map((path) => ({ id: id(path), path })),
		assets: assets.map((path) => ({ id: id(path) as string as AssetId, path, bytes: 1, sha256: '' })),
		missing: missing.map(id),
		unlisted,
	},
	emptyFolders,
});

describe('folders of a project', () => {
	it('are read from every path, and empty ones stay beside them', () => {
		const found = foldersOf(tree(['a/b/x.md', 'y.md'], { unlisted: ['c/z.bin'], emptyFolders: ['d/e'] }));
		expect(found.sort()).toEqual(['a', 'a/b', 'c', 'd', 'd/e']);
	});
});

describe('names nobody has to think about', () => {
	it('finds a free one, also against names that differ only in case', () => {
		const project = tree(['Untitled.md', 'untitled 2.md'], { emptyFolders: ['New folder'] });
		expect(freeDocumentPath(project, '', 'Untitled')).toBe('Untitled 3.md');
		expect(freeFolderPath(project, '', 'New folder')).toBe('New folder 2');
		expect(freeFolderPath(project, 'New folder', 'New folder')).toBe('New folder/New folder');
	});

	it.each([
		'.md',
		'.txt',
		'.json',
		'.csv',
		'.jsonl',
	])('finds one for %s inside a folder that holds nothing', (ending) => {
		const project = tree(['Untitled.md'], { emptyFolders: ['Ideas', 'Ideas/Deep/Deeper'] });
		for (const folder of ['Ideas', 'Ideas/Deep', 'Ideas/Deep/Deeper'])
			expect(freeDocumentPath(project, folder, 'Untitled', ending)).toBe(`${folder}/Untitled${ending}`);
	});

	it('comes to an end where files stand in the way, also where a file has the name of the folder', () => {
		const names = ['Untitled.md', ...Array.from({ length: 300 }, (_, copy) => `Untitled ${copy + 2}.md`)];
		expect(freeDocumentPath(tree(names), '', 'Untitled')).toBe('Untitled 302.md');
		expect(freeDocumentPath(tree(['a.md']), 'a.md', 'Untitled')).toBe('a.md/Untitled.md');
		expect(freePathLike(tree(['b/Plan.MD']), 'b/plan.md')).toBe('b/plan 2.md');
		expect(freePathLike(tree([]), 'b/plan.md')).toBe('b/plan.md');
	});

	it('knows how a found file can join, and keeps what a file manager left out of sight', () => {
		const found = ['a.md', 'O\u0308l.md', 'old.markdown', 'why?.md', 'a.docx', '.DS_Store', 'b/Thumbs.db'];
		const { contents } = tree([], { unlisted: found });
		expect(visibleUnlisted(contents).map((path) => [path, adoptabilityOf(path)])).toEqual([
			['a.md', 'as-it-is'],
			['O\u0308l.md', 'as-it-is'],
			['old.markdown', 'renamed'],
			['why?.md', 'renamed'],
			['a.docx', 'impossible'],
		]);
	});

	it('keeps the ending when a person types none, and normalizes what was typed', () => {
		expect(typedName(' Plan ', 'old.txt')).toBe('Plan.txt');
		expect(typedName('Plan.md', 'old.txt')).toBe('Plan.md');
		expect(typedName('Cafe\u0301', '')).toBe('Café');
	});
});

describe('moving a document', () => {
	it.each([
		['b/X.md', 'path-taken'],
		['plan.exe', 'not-a-document-ending'],
		['.hidden.md', 'hidden-name'],
		['a.md/inside.md', null],
	])('to %s answers %s', (path, problem) => {
		const plan = planFileMove(tree(['a.md', 'b/x.md']), { kind: 'document', id: id('a.md') }, path);
		expect(plan.status === 'refused' ? plan.problem : null).toBe(problem);
	});

	it('leaves a picture a picture', () => {
		const picture = { kind: 'asset', id: id('p.png') as string as AssetId } as const;
		const move = (path: string) => planFileMove(tree(['a.md'], { assets: ['p.png'] }), picture, path);
		expect(move('b/cat.JPG')).toMatchObject({ status: 'planned', moves: [{ ...picture, path: 'b/cat.JPG' }] });
		expect(typedName('cat', 'p.png')).toBe('cat.png');
		expect(move('A.MD').status).toBe('refused');
	});

	it('uses up the empty folder it goes into', () => {
		const plan = planFileMove(
			tree(['a.md'], { emptyFolders: ['b', 'c'] }),
			{ kind: 'document', id: id('a.md') },
			'b/a.md',
		);
		expect(plan).toEqual({
			status: 'planned',
			moves: [{ kind: 'document', id: id('a.md'), path: 'b/a.md' }],
			emptyFolders: ['c'],
		});
	});
});

describe('moving a folder', () => {
	it('takes its pictures along', () => {
		const plan = planFolderMove(tree(['a/x.md'], { assets: ['a/p.png', 'q.png'] }), 'a', 'c');
		expect(plan).toMatchObject({ status: 'planned', moves: [{ path: 'c/x.md' }, { kind: 'asset', path: 'c/p.png' }] });
	});

	it('moves every document in it and the empty folders below', () => {
		const project = tree(['a/x.md', 'a/b/y.md', 'ab/z.md'], { emptyFolders: ['a/empty'] });
		expect(planFolderMove(project, 'a', 'c/a')).toEqual({
			status: 'planned',
			moves: [
				{ kind: 'document', id: id('a/x.md'), path: 'c/a/x.md' },
				{ kind: 'document', id: id('a/b/y.md'), path: 'c/a/b/y.md' },
			],
			emptyFolders: ['c/a/empty'],
		});
	});

	it('may change only the case of its name', () => {
		expect(planFolderMove(tree(['notes/x.md']), 'notes', 'Notes').status).toBe('planned');
	});

	it.each([
		['into itself', tree(['a/x.md']), 'a/b', 'into-itself'],
		['onto another folder', tree(['a/x.md', 'b/y.md']), 'B', 'path-taken'],
		['onto a file', tree(['a/x.md', 'b.md']), 'b.md', 'path-taken'],
		['with a file the project does not list', tree(['a/x.md'], { unlisted: ['a/u'] }), 'c', 'holds-other-files'],
		['with a missing document', tree(['a/x.md'], { missing: ['a/x.md'] }), 'c', 'holds-other-files'],
		['to a name some systems refuse', tree(['a/x.md']), 'con', 'reserved-name'],
	])('is refused %s', (_, project, to, problem) => {
		expect(planFolderMove(project, 'a', to)).toEqual({ status: 'refused', problem });
	});
});
