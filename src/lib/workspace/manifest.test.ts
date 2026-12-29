import { describe, expect, it } from 'vitest';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId } from './identity.ts';
import {
	MAX_MANIFEST_CHARACTERS,
	manifestText,
	type ProjectManifest,
	parseProjectManifest,
	parseWorkspaceManifest,
	readManifest,
} from './manifest.ts';

const project = (changes: Partial<Record<keyof ProjectManifest | 'extra', unknown>> = {}) =>
	JSON.stringify({
		kind: 'portable-project',
		format: 1,
		id: newProjectId(),
		name: 'Budget',
		documents: [],
		assets: [],
		...changes,
	});
const problemOf = (text: string) => {
	const parsed = parseProjectManifest(text);
	return parsed.ok ? null : parsed.problem;
};
const entry = (path: string, id: string = newDocumentId()) => ({ id, path });
const asset = (path: string, sha256 = '0'.repeat(64)) => ({ id: newAssetId(), path, bytes: 1, sha256 });

describe('project manifest', () => {
	it('survives writing and reading', () => {
		const parsed = parseProjectManifest(project({ documents: [entry('a.md')], assets: [asset('b.png')] }));
		if (!parsed.ok) throw new Error(parsed.problem);
		expect(parsed.migratedFrom).toBeNull();
		expect(parseProjectManifest(manifestText(parsed.manifest))).toEqual(parsed);
	});

	it.each([
		['not JSON', '{', 'not-json'],
		['a list', '[]', 'wrong-kind'],
		['another kind', project({ kind: 'portable-workspace' }), 'wrong-kind'],
		['a newer format', project({ format: 2 }), 'newer-format'],
		['a format that is no count', project({ format: '1' }), 'invalid-shape'],
		['a format before the first', project({ format: 0 }), 'invalid-shape'],
		['a field nobody knows', project({ extra: 1 }), 'invalid-shape'],
		['an identity that is a path', project({ id: '../../outside' }), 'invalid-shape'],
		['a path that leaves the project', project({ documents: [entry('../a.md')] }), 'invalid-shape'],
		['a damaged digest', project({ assets: [asset('a.png', 'abc')] }), 'invalid-shape'],
		[
			'one identity twice',
			project({ documents: [entry('a.md', 'same-identity'), entry('b.md', 'same-identity')] }),
			'repeated-identity',
		],
		['one path twice', project({ documents: [entry('a.md'), entry('A.md')] }), 'colliding-paths'],
		[
			'a file that is also a folder',
			project({ documents: [entry('a.md/b.md')], assets: [asset('a.md')] }),
			'colliding-paths',
		],
		['a folder that is also a file', project({ documents: [entry('a.md'), entry('a.md/b.md')] }), 'colliding-paths'],
		['far too much text', ' '.repeat(MAX_MANIFEST_CHARACTERS + 1), 'too-large'],
	])('refuses %s', (_, text, problem) => expect(problemOf(text)).toBe(problem));
});

it('reads a workspace manifest and refuses a project in its place', () => {
	const manifest = { kind: 'portable-workspace' as const, format: 2 as const, id: newWorkspaceId() };
	expect(parseWorkspaceManifest(manifestText(manifest))).toEqual({ ok: true, manifest, migratedFrom: null });
	expect(parseWorkspaceManifest(project())).toEqual({ ok: false, problem: 'wrong-kind' });
});

describe('format migration', () => {
	const read = (text: string, migrations: Parameters<typeof readManifest>[1]['migrations']) =>
		readManifest<object>(text, {
			kind: 'example',
			format: 3,
			migrations,
			accept: (candidate) => ('title' in (candidate as object) ? (candidate as object) : 'invalid-shape'),
		});
	const first = JSON.stringify({ kind: 'example', format: 1, label: 'x' });
	const rename = { 1: ({ label, ...rest }: Record<string, unknown>) => ({ ...rest, title: label }) };

	it('goes one format at a time and says where it started', () => {
		expect(read(first, { ...rename, 2: (manifest) => ({ ...manifest, tags: [] }) })).toEqual({
			ok: true,
			manifest: { kind: 'example', format: 3, title: 'x', tags: [] },
			migratedFrom: 1,
		});
	});

	it('refuses instead of skipping a missing, throwing or wrong step', () => {
		expect(read(first, rename)).toEqual({ ok: false, problem: 'no-migration' });
		const broken = () => {
			throw new Error('private text');
		};
		expect(read(first, { ...rename, 2: broken })).toEqual({ ok: false, problem: 'invalid-shape' });
		expect(read(first, { 1: () => ({}), 2: () => ({}) })).toEqual({ ok: false, problem: 'invalid-shape' });
	});
});
