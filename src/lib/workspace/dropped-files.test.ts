import { describe, expect, it } from 'vitest';
import { droppedFiles } from './dropped-files.ts';

type Tree = { [name: string]: string | Tree };

function entryOf(name: string, content: string | Tree): FileSystemEntry {
	if (typeof content === 'string')
		return {
			name,
			isDirectory: false,
			file: (done: (file: File) => void) => done(new File([content], name)),
		} as unknown as FileSystemEntry;
	const portions = Object.entries(content).map(([inside, value]) => [entryOf(inside, value)]);
	const createReader = () => ({
		readEntries: (done: (entries: FileSystemEntry[]) => void) => done(portions.shift() ?? []),
	});
	return { name, isDirectory: true, createReader } as unknown as FileSystemEntry;
}

const transferOf = (dropped: Tree) =>
	({
		items: Object.entries(dropped).map(([name, content]) => ({ webkitGetAsEntry: () => entryOf(name, content) })),
		files: Object.entries(dropped).map(([name, content]) => new File([String(content)], name)),
	}) as unknown as DataTransfer;

const pathsOf = async (dropped: Tree) => (await droppedFiles(transferOf(dropped)))?.map(({ path }) => path);

describe('files that were dropped', () => {
	it('come as they are when no folder is among them', async () => {
		expect(await pathsOf({ 'a.md': 'x', '.env': 'x' })).toEqual(['a.md', '.env']);
	});

	it('come out of every folder, in all the portions a browser gives', async () => {
		const dropped = { Trip: { 'day.md': 'x', img: { 'sea.png': 'x', 'sun.png': 'x' } }, 'b.md': 'x' };
		expect(await pathsOf(dropped)).toEqual(['Trip/day.md', 'Trip/img/sea.png', 'Trip/img/sun.png', 'b.md']);
	});

	it('leave behind what programs keep in a folder', async () => {
		const dropped = {
			Site: { node_modules: { 'readme.md': 'x' }, '.git': { 'x.md': 'x' }, '.DS_Store': 'x', 'a.md': 'x' },
		};
		expect(await pathsOf(dropped)).toEqual(['Site/a.md']);
	});

	it('are refused together when a project could not hold them', async () => {
		const many = Object.fromEntries(Array.from({ length: 20_002 }, (_, at) => [`${at}.md`, 'x']));
		expect(await pathsOf({ many })).toBeUndefined();
	});
});
