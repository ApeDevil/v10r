import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
	COST_DISCIPLINE_SOURCE,
	COST_INVENTORY_SOURCE,
	readCostDiscipline,
	readFindings,
} from '#lib/server/docs/cost-discipline.ts';
import { AMPLIFICATION_EXAMPLES } from './amplification.ts';
import { CONTRACT_KINDS, contractKind, EXPOSURE_MODES } from './exposure.ts';

const findings = readFindings(readFileSync(COST_INVENTORY_SOURCE, 'utf8'));
const discipline = readCostDiscipline(readFileSync(COST_DISCIPLINE_SOURCE, 'utf8'));

const SOURCE_PATH = /#lib\/[\w./-]+|[\w-][\w./-]*\.(?:ts|json)\b/;
const MEMBER_OF: Readonly<Record<string, string>> = { browserQuery: 'REQUEST_STATE' };
const CALL_OPTIONS: ReadonlySet<string> = new Set(['ContentLength', 'maxDuration']);
const CALL_SITE_SOURCE: Readonly<Record<string, string>> = { createLimiter: '#lib/server/http/rate-limit.ts' };

function resolveSource(path: string): string {
	if (path.startsWith('#lib/')) return path.replace('#lib/', 'src/lib/');
	const candidates = [path, `src/lib/server/${path}`].filter((candidate) => existsSync(candidate));
	if (candidates.length !== 1) throw new Error(`"${path}" names ${candidates.length} files, not one`);
	return candidates[0] as string;
}

function canonicalSources(): ReadonlyMap<string, string> {
	const sources = new Map<string, string>();
	let previous: string | null = null;
	for (const row of discipline.contracts) {
		const path = row.where.match(SOURCE_PATH)?.[0];
		const source: string | null = path ? resolveSource(path) : row.where.includes('same file') ? previous : null;
		if (source) sources.set(row.where, source);
		previous = source;
	}
	return sources;
}

function sourceOf(word: string, sources: ReadonlyMap<string, string>): string | null {
	const declaredIn = MEMBER_OF[word] ?? word;
	if (CALL_SITE_SOURCE[declaredIn]) return resolveSource(CALL_SITE_SOURCE[declaredIn]);
	const row = discipline.contracts.find((contract) => new RegExp(`\\b${declaredIn}\\b`).test(contract.where));
	return row ? (sources.get(row.where) ?? null) : null;
}

function jsonKeys(value: unknown, keys = new Set<string>()): Set<string> {
	if (value && typeof value === 'object')
		for (const [key, child] of Object.entries(value)) {
			keys.add(key);
			jsonKeys(child, keys);
		}
	return keys;
}

function declaredNames(file: string): { exports: Set<string>; identifiers: Set<string> } {
	const text = readFileSync(file, 'utf8');
	if (file.endsWith('.json')) return { exports: new Set(), identifiers: jsonKeys(JSON.parse(text)) };
	const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
	const exports = new Set<string>();
	const identifiers = new Set<string>();
	for (const statement of sourceFile.statements) {
		const exported = ts.canHaveModifiers(statement)
			? ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
			: false;
		if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause))
			for (const element of statement.exportClause.elements) exports.add(element.name.text);
		if (!exported) continue;
		if (ts.isVariableStatement(statement))
			for (const declaration of statement.declarationList.declarations)
				if (ts.isIdentifier(declaration.name)) exports.add(declaration.name.text);
		if (
			(ts.isFunctionDeclaration(statement) ||
				ts.isClassDeclaration(statement) ||
				ts.isInterfaceDeclaration(statement) ||
				ts.isTypeAliasDeclaration(statement) ||
				ts.isEnumDeclaration(statement)) &&
			statement.name
		)
			exports.add(statement.name.text);
	}
	const visit = (node: ts.Node): void => {
		if (ts.isIdentifier(node)) identifiers.add(node.text);
		ts.forEachChild(node, visit);
	};
	visit(sourceFile);
	return { exports, identifiers };
}

function declares(file: string, word: string): boolean {
	const names = declaredNames(file);
	const inner = file.endsWith('.json') || MEMBER_OF[word] !== undefined || CALL_OPTIONS.has(word);
	return inner ? names.identifiers.has(word) : names.exports.has(word);
}

const contractWords = [
	...new Set([...EXPOSURE_MODES.flatMap((mode) => mode.contracts), ...CONTRACT_KINDS.flatMap((kind) => kind.where)]),
];

describe('the cost-exposure map', () => {
	it('places every finding of the inventory, and names only findings it has', () => {
		const placed = new Set(EXPOSURE_MODES.flatMap((mode) => mode.findings));
		expect(findings.filter((finding) => !placed.has(finding.number)).map((finding) => finding.number)).toEqual([]);
		expect([...placed].filter((number) => !findings.some((finding) => finding.number === number))).toEqual([]);
	});

	it('names contracts the canonical table declares', () => {
		for (const word of EXPOSURE_MODES.flatMap((mode) => mode.contracts))
			expect(
				discipline.contracts.some((row) => row.where.includes(word)),
				word,
			).toBe(true);
	});

	it('illustrates every amplification example once', () => {
		const examples = EXPOSURE_MODES.flatMap((mode) => (mode.example ? [mode.example] : []));
		expect(examples.sort()).toEqual(AMPLIFICATION_EXAMPLES.map((example) => example.id).sort());
	});

	it('gives every contract of the canonical table a kind', () => {
		expect(discipline.contracts.filter((row) => contractKind(row.where) === null)).toEqual([]);
		expect(contractKind('`DYNAMIC_RENDER_BUDGET` (same file)')).toBe('budget');
		expect(contractKind('`browserQuery` in `REQUEST_STATE`')).toBe('admission');
	});

	it('binds every contract word to the source the canonical table places it in', () => {
		const sources = canonicalSources();
		expect(contractWords.length).toBeGreaterThan(0);
		const unbound = contractWords.flatMap((word) => {
			const file = sourceOf(word, sources);
			if (!file) return [`${word}: the canonical contract table names no source file for it`];
			if (!existsSync(file)) return [`${word}: ${file} does not exist`];
			if (!declares(file, word))
				return [`${word}: ${file} no longer declares it; rename the contract word in exposure.ts and the table`];
			return [];
		});
		expect(unbound).toEqual([]);
	});

	it('does not count a comment or an absent name as a declaration', () => {
		expect(declares('src/lib/server/http/crawlable-address.ts', 'CRAWLABLE_QUERY')).toBe(true);
		expect(declares('src/lib/server/http/static-delivery.ts', 'CRAWLABLE_QUERY')).toBe(false);
		expect(declares('src/lib/server/http/crawlable-address.ts', 'CRAWLABLE_QUERY_RENAMED')).toBe(false);
	});
});
