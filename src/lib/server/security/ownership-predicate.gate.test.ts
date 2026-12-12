/**
 * OWNERSHIP PREDICATE GATE — a caller-supplied parent must be proven owned.
 *
 * A mutation that scopes its WHERE by `userId` proves the ROW belongs to the
 * caller, not the DESTINATION: writing a caller-supplied `folderId` or
 * `parentId` unchecked produces a cross-tenant tree, which — because
 * `parent_id` is `ON DELETE CASCADE`, and Postgres cascades have no notion of a
 * user — the other party's ordinary delete then reaches into.
 *
 * A per-function test that passes `null` as the destination never exercises
 * the unchecked path. That is exactly the kind of hole a shape gate catches and
 * a behaviour test misses.
 *
 * Rule: a file that writes a folder/parent FK must also reference
 * `assertOwnedDestination`.
 *
 * Honest limits: this proves the helper is mentioned in the file, not that it
 * is called on every branch or with the right table. It catches "forgot
 * entirely", which is the failure that actually occurs.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src', 'lib', 'server');

/** Writes a caller-supplied parent/folder FK into a row. */
const WRITES_PARENT_FK =
	/\.values\(\s*\{[^}]*\b(parentId|folderId)\b[^}]*\}|\.set\(\s*\{[^}]*\b(parentId|folderId)\b[^}]*\}/s;

/**
 * Files reviewed as not needing the check, with the reason.
 * `updatePostMetadata`/`updateAssetMetadata` DO call it — they are not here.
 */
const ALLOWLIST: Record<string, string> = {
	'privacy/mutations.ts':
		'Erasure only clears placements (`folderId: null`) before the folders cascade; it never writes a caller-supplied destination.',
};

function candidateFiles(): string[] {
	return (readdirSync(SRC, { recursive: true }) as string[]).filter(
		(e) => e.endsWith('.ts') && !e.endsWith('.test.ts') && (e.includes('mutations') || e.includes('folders')),
	);
}

describe('ownership predicate', () => {
	it('scans a non-empty set of mutation modules', () => {
		expect(candidateFiles().length).toBeGreaterThan(3);
	});

	it('every module writing a parent FK also asserts destination ownership', () => {
		const offenders: string[] = [];
		for (const rel of candidateFiles()) {
			const source = readFileSync(join(SRC, rel), 'utf8');
			const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
			if (!WRITES_PARENT_FK.test(code)) continue;
			if (code.includes('assertOwnedDestination')) continue;
			if (ALLOWLIST[rel.split('\\').join('/')]) continue;
			offenders.push(rel);
		}
		expect(
			offenders,
			`These write a caller-supplied parentId/folderId without asserting the destination belongs to the user:\n  ${offenders.join('\n  ')}`,
		).toEqual([]);
	});

	it('the recursive folder walks stay owner-scoped in BOTH terms', () => {
		// Scoping only the seed lets the walk climb through another user's rows.
		// collectSubtreeIds feeds the audit log and the Neo4j sync, so an unscoped
		// recursive term lets one user's delete emit operations on foreign rows.
		const source = readFileSync(join(SRC, 'db', 'shared', 'folder-tree.ts'), 'utf8');
		// Code only: a docblock that names `UNION ALL` while explaining a hazard is not a CTE.
		const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
		const recursiveTerms = code.match(/UNION ALL[\s\S]*?\)/g) ?? [];
		expect(recursiveTerms.length).toBeGreaterThanOrEqual(2);
		for (const term of recursiveTerms) {
			expect(term, 'a recursive CTE term lost its user_id filter').toMatch(/user_id/);
		}
	});
});
