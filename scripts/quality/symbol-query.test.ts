import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import {
	createSymbolQuery,
	type Declaration,
	isGeneratedSurface,
	matchesProtectedPath,
	parseArguments,
} from './symbol-query.ts';

const FIXTURE: Record<string, string> = {
	'src/decision.ts': 'export const allowed = { allowed: true };\nexport const denied = { allowed: false };\n',
	'src/index.ts': "export { allowed, denied } from './decision';\n",
	'src/consumer.ts':
		"import { allowed } from './index';\n// allowed is what pick returns\nexport const pick = () => allowed;\nexport const label = 'allowed';\n",
	'src/flags.ts': 'export const allowed = true;\n',
	'src/View.svelte': '<script lang="ts">\n\timport { allowed } from \'./index\';\n</script>\n\n{allowed.allowed}\n',
	'docs/notes.md': 'The `allowed` decision lets a request through.\n',
	'docs/pattern-library/decision.md': 'Generated page naming allowed.\n',
};

let root: string;
let query: ReturnType<typeof createSymbolQuery>;
let decision: Declaration;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'symbol-query-'));
	for (const [path, text] of Object.entries(FIXTURE)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	query = createSymbolQuery({
		root,
		sourceFiles: Object.keys(FIXTURE).filter((path) => path.endsWith('.ts')),
		textFiles: Object.keys(FIXTURE),
		compilerOptions: {
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			target: ts.ScriptTarget.ES2022,
			noEmit: true,
			types: [],
		},
		protectedPatterns: ['docs/notes.md'],
	});
	const resolution = query.resolve('allowed', 'src/decision.ts');
	if (resolution.status !== 'resolved') throw new Error(`fixture did not resolve: ${resolution.status}`);
	decision = resolution.declaration;
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('resolve', () => {
	test('reports two exported top-level declarations of one name as ambiguous', () => {
		const resolution = query.resolve('allowed');
		expect(resolution.status).toBe('ambiguous');
		if (resolution.status === 'ambiguous') {
			expect(resolution.candidates.map((candidate) => candidate.path)).toContain('src/flags.ts');
		}
	});

	test('narrows to one declaration by path', () => {
		expect(decision).toMatchObject({ path: 'src/decision.ts', line: 1, column: 14, exported: true });
	});

	test('reports a name that is declared nowhere as missing', () => {
		expect(query.resolve('nowhereDeclared').status).toBe('missing');
	});
});

describe('references', () => {
	test('follow the barrel to the consumer and label each role', () => {
		const { references } = query.references('allowed', decision);
		const roles = references.map((reference) => `${reference.path}:${reference.role}`);
		expect(roles).toEqual([
			'src/consumer.ts:import',
			'src/consumer.ts:use',
			'src/decision.ts:declaration',
			'src/index.ts:re-export',
		]);
		expect(references.some((reference) => reference.path === 'src/flags.ts')).toBe(false);
	});

	test('list what the compiler cannot see instead of treating the result as complete', () => {
		const { residue } = query.references('allowed', decision);
		const svelte = residue.filter((row) => row.kind === 'svelte');
		expect(svelte.length).toBeGreaterThan(0);
		expect(svelte.every((row) => row.importsName)).toBe(true);
		expect(residue.some((row) => row.kind === 'generated' && row.path === 'docs/pattern-library/decision.md')).toBe(
			true,
		);
		const consumerText = residue.filter((row) => row.kind === 'text' && row.path === 'src/consumer.ts');
		expect(consumerText.map((row) => row.line)).toEqual([2, 4]);
		expect(residue.find((row) => row.path === 'docs/notes.md')?.protected).toBe(true);
	});

	test('bound each excerpt to one line', () => {
		const { references } = query.references('allowed', decision);
		expect(references.every((reference) => !reference.excerpt.includes('\n'))).toBe(true);
	});
});

describe('rename preview', () => {
	test('propagates the new name to importers by default', () => {
		const preview = query.renamePreview('allowed', decision, 'granted', 'propagate');
		expect(preview.status).toBe('previewed');
		if (preview.status !== 'previewed') return;
		expect(preview.edits.every((edit) => edit.replacement === 'granted')).toBe(true);
		expect(new Set(preview.edits.map((edit) => edit.path))).toEqual(
			new Set(['src/consumer.ts', 'src/decision.ts', 'src/index.ts']),
		);
	});

	test('keeps importer names behind an alias when asked', () => {
		const preview = query.renamePreview('allowed', decision, 'granted', 'keep');
		if (preview.status !== 'previewed') throw new Error(preview.reason);
		expect(preview.edits.some((edit) => edit.replacement.includes(' as '))).toBe(true);
		expect(preview.residue.some((row) => row.kind === 'text' && row.path === 'src/consumer.ts' && row.line === 3)).toBe(
			true,
		);
	});

	test('never writes a file', () => {
		query.renamePreview('allowed', decision, 'granted', 'propagate');
		for (const [path, text] of Object.entries(FIXTURE)) expect(readFileSync(join(root, path), 'utf8')).toBe(text);
	});
});

describe('policies', () => {
	test('protected patterns match like the Goal Driver list', () => {
		expect(matchesProtectedPath('src/lib/server/db/schema.ts', ['src/lib/server/db/*'])).toBe(true);
		expect(matchesProtectedPath('src/lib/server/dbx.ts', ['src/lib/server/db/*'])).toBe(false);
		expect(matchesProtectedPath('drizzle/migrations/0001.sql', ['*migrations/*'])).toBe(true);
	});

	test('generated surfaces are recognised by path', () => {
		expect(isGeneratedSurface('docs/pattern-library/singleflight.md')).toBe(true);
		expect(isGeneratedSurface('.svelte-kit/types/src/routes/proxy+page.server.ts')).toBe(true);
		expect(isGeneratedSurface('src/lib/server/abuse/decision.ts')).toBe(false);
	});

	test('the alias policy accepts only propagate or keep', () => {
		expect(parseArguments(['rename', 'a', 'b', '--alias', 'keep']).alias).toBe('keep');
		expect(parseArguments(['refs', 'a']).alias).toBe('propagate');
		expect(() => parseArguments(['rename', 'a', 'b', '--alias', 'prefix'])).toThrow();
	});
});
