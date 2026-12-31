import { describe, expect, it } from 'vitest';
import { newAssetId, newDocumentId } from './identity.ts';
import { matchMovedFiles } from './moved-files.ts';

const lost = (path: string, sha256: string | null = null) => ({
	id: newDocumentId(),
	kind: 'document' as const,
	path,
	sha256,
});
const found = (path: string, sha256: string | null = null) => ({ path, sha256 });
const places = (...input: Parameters<typeof matchMovedFiles>) =>
	matchMovedFiles(...input).map(({ from, to, sameContent }) => [from, to, sameContent]);

describe('where missing files went', () => {
	it('follows the content to another name', () => {
		expect(places([lost('a.md', 'x'), lost('b.md', 'y')], [found('d.md', 'y'), found('c.md', 'x')])).toEqual([
			['a.md', 'c.md', true],
			['b.md', 'd.md', true],
		]);
	});

	it('tells files with one content apart by their name, and leaves the others alone', () => {
		expect(places([lost('a.md', 'x'), lost('b.md', 'x')], [found('new/a.md', 'x'), found('new/b.md', 'x')])).toEqual([
			['a.md', 'new/a.md', true],
			['b.md', 'new/b.md', true],
		]);
		expect(places([lost('a.md', 'x'), lost('b.md', 'x')], [found('c.md', 'x'), found('d.md', 'x')])).toEqual([]);
	});

	it('marks what only the name speaks for', () => {
		expect(places([lost('a.md', 'x'), lost('b.md')], [found('new/a.md', 'z'), found('B.md')])).toEqual([
			['a.md', 'new/a.md', false],
			['b.md', 'B.md', false],
		]);
	});

	it('pairs one missing file with one new file of its kind, and never two', () => {
		expect(places([lost('a.md')], [found('b.md'), found('photo.png')])).toEqual([['a.md', 'b.md', false]]);
		expect(places([lost('a.md')], [found('b.md'), found('c.md')])).toEqual([]);
		expect(places([lost('a.md'), lost('b.md')], [found('c.md')])).toEqual([]);
	});

	it('keeps what kind of file it was', () => {
		const picture = { id: newAssetId(), kind: 'asset' as const, path: 'a.png', sha256: 'x' };
		expect(matchMovedFiles([picture], [found('b.png', 'x')])).toEqual([
			{ id: picture.id, kind: 'asset', from: 'a.png', to: 'b.png', sameContent: true },
		]);
	});
});
