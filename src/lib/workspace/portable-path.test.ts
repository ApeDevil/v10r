import { describe, expect, it } from 'vitest';
import {
	documentPathProblem,
	MAX_PATH_BYTES,
	pathProblem,
	pathsCanCoexist,
	projectFolderName,
} from './portable-path.ts';

describe('pathProblem', () => {
	it.each([
		'a.md',
		'notes/2026/plan.md',
		'Größe/日本.csv',
		'read me.txt',
		'console.md',
		'notes/project.json',
	])('accepts %s', (path) => expect(pathProblem(path)).toBeNull());

	it.each([
		['', 'empty'],
		['/a.md', 'not-relative'],
		['a//b.md', 'not-relative'],
		['a/../b.md', 'not-relative'],
		['./a.md', 'not-relative'],
		['.git/config', 'hidden-name'],
		['.workspace/history/x.txt', 'hidden-name'],
		['a\\b.md', 'unsafe-character'],
		['C:/a.md', 'unsafe-character'],
		['a\u0000.md', 'unsafe-character'],
		['a\u202Edm.exe', 'unsafe-character'],
		['a\uD83D.md', 'unsafe-character'],
		['a.', 'unsafe-ending'],
		['folder /a.md', 'unsafe-ending'],
		['a.lnk', 'unsafe-ending'],
		['a.md.crswap', 'unsafe-ending'],
		['AUX.txt', 'reserved-name'],
		['com1', 'reserved-name'],
		['Project.JSON', 'reserved-name'],
		['u\u0308.md', 'not-normalized'],
		[`${'ü'.repeat(120)}.md`, 'too-long'],
		['abc/'.repeat(MAX_PATH_BYTES), 'too-long'],
	])('refuses %j as %s', (path, problem) => expect(pathProblem(path)).toBe(problem));

	it('lets a document end only in names the browser saves without asking a server', () => {
		expect(documentPathProblem('sheet.CSV')).toBeNull();
		for (const path of ['sheet.xlsx', 'page.html', 'plain'])
			expect(documentPathProblem(path)).toBe('not-a-document-ending');
	});
});

it('knows which paths a disk cannot hold together', () => {
	expect(pathsCanCoexist('a/b.md', 'a/c.md')).toBe(true);
	expect(pathsCanCoexist('a.md', 'a.md2')).toBe(true);
	expect(pathsCanCoexist('A/b.md', 'a/B.md')).toBe(false);
	expect(pathsCanCoexist('Straße.md', 'STRASSE.md')).toBe(false);
	expect(pathsCanCoexist('a', 'a/b.md')).toBe(false);
});

describe('projectFolderName', () => {
	it.each([
		['Budget 2027', 'Budget 2027'],
		['Q1/Q2: plan?', 'Q1 Q2 plan'],
		['...', 'Project'],
		['CON', 'Project'],
		['../../etc', 'etc'],
		['日'.repeat(100), '日'.repeat(40)],
	])('turns %s into %s', (name, folder) => {
		expect(projectFolderName(name, [])).toBe(folder);
		expect(pathProblem(folder)).toBeNull();
	});

	it('never reuses a folder that differs only in case', () => {
		expect(projectFolderName('Budget', ['budget', 'Budget 2'])).toBe('Budget 3');
	});
});
