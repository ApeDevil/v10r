import { pathCollisionKey } from './portable-path.ts';
import type { MovedFile } from './storage.ts';

export interface MissingFile extends Pick<MovedFile, 'id' | 'kind'> {
	path: string;
	/** Null when nobody knows what was in it. */
	sha256: string | null;
}

export interface FoundFile {
	path: string;
	/** Null when no missing file has its size, so it was not read. */
	sha256: string | null;
}

const nameKey = (path: string) => pathCollisionKey(path.slice(path.lastIndexOf('/') + 1));
const endingKey = (path: string) => /\.[^./]*$/.exec(nameKey(path))?.[0] ?? '';

/**
 * Says where missing files went. One content in several places counts only where the name tells them apart, because a
 * wrong answer would give a document the earlier versions of another one.
 */
export function matchMovedFiles(missing: readonly MissingFile[], found: readonly FoundFile[]): MovedFile[] {
	const lost = new Set(missing);
	const free = new Set(found);
	const moved: MovedFile[] = [];

	function pair(keyOf: (file: MissingFile | FoundFile) => string | null, sameContent: boolean) {
		const groups = new Map<string, { lost: MissingFile[]; free: FoundFile[] }>();
		const groupOf = (file: MissingFile | FoundFile) => {
			const key = keyOf(file);
			if (key === null) return null;
			const group = groups.get(key) ?? { lost: [], free: [] };
			groups.set(key, group);
			return group;
		};
		for (const file of lost) groupOf(file)?.lost.push(file);
		for (const file of free) groupOf(file)?.free.push(file);
		for (const group of groups.values()) {
			const [from, to] = [group.lost[0], group.free[0]];
			if (group.lost.length !== 1 || group.free.length !== 1) continue;
			lost.delete(from);
			free.delete(to);
			moved.push({ id: from.id, kind: from.kind, from: from.path, to: to.path, sameContent });
		}
	}

	pair(({ path, sha256 }) => sha256 && `${sha256} ${nameKey(path)}`, true);
	pair(({ sha256 }) => sha256, true);
	pair(({ path }) => nameKey(path), false);
	if (lost.size === 1) pair(({ path }) => endingKey(path) || null, false);
	return moved;
}
