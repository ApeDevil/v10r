/**
 * METERED-CALL GATE — every call that spends a model provider's metered units (tokens,
 * embeddings, image input) is charged to a daily AI budget before it runs, or is listed here
 * with the reason it is not.
 *
 * The scan finds each server file that calls the AI SDK's `embed`, `embedMany`, `generateText`,
 * `streamText`, `generateObject`, `streamObject` or `generateImage`. Each must appear in
 * `METERED_CALL_SITES` with how it is budgeted, and its source must show that mechanism. A new
 * call site fails until someone decides how it is paid for.
 *
 * What it cannot prove: that the budget id is the right person, or that an estimate is close.
 * `budget.test.ts` holds the reservation's arithmetic; `embed.test.ts` holds the embedding order.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

type Budgeting =
	/** `reserveTokens` / `reserveGeneration` / `reserveEmbedding` before the call, settled after. */
	| { kind: 'reserve' }
	/**
	 * A model loop admitted step by step: every `streamText` call carries an `admittedSteps`
	 * `prepareStep` built on a `createStepAdmission` (reserve before each step, settle after).
	 */
	| { kind: 'step-admission' }
	/** Not budgeted; the reason says what bounds it instead. */
	| { kind: 'exempt'; reason: string };

const METERED_CALL_SITES: Record<string, Budgeting> = {
	'src/lib/server/ai/chat-orchestrator.ts': { kind: 'step-admission' },
	'src/lib/server/imagemeta/extract.ts': { kind: 'reserve' },
	'src/lib/server/showcases/image-kit/vision.ts': { kind: 'reserve' },
	'src/lib/server/retrieval/embed.ts': { kind: 'reserve' },
	'src/lib/server/retrieval/ingest/contextual-prep.ts': { kind: 'reserve' },
	'src/lib/server/retrieval/ingest/entity-extract.ts': { kind: 'reserve' },
	'src/lib/server/showcases/image-kit/embed.ts': { kind: 'reserve' },
	'src/lib/server/showcases/cycle/ai-handlers.ts': { kind: 'reserve' },
	'src/lib/server/ai/connection-test.ts': {
		kind: 'exempt',
		reason: 'administrators only, 16 output tokens, one call per click on the connection form',
	},
	'src/lib/server/pim/recipe-proposal.ts': {
		kind: 'exempt',
		reason:
			'no route calls it: the local PIM script runs it with the operator’s own model and key, three rounds at most',
	},
};

/**
 * Sites whose callers are anonymous showcase visitors: every admission they make, the query
 * embedding inside `retrieve` included, is optional work (`ReserveOptions.optional`), refused when
 * the shared budget cannot be read so it never spends the outage allowance kept for required
 * work (#38). The count is lexical: each admission call needs its own `optional: true`.
 */
const OPTIONAL_ONLY_SITES = [
	'src/lib/server/showcases/cycle/ai-handlers.ts',
	'src/lib/server/showcases/image-kit/embed.ts',
	'src/lib/server/showcases/image-kit/vision.ts',
];
const ADMISSION_CALL = /\b(?:reserve(?:Tokens|Generation|Embedding)|generateEmbedding|retrieve)\(\s*[A-Za-z]/;
const OPTIONAL = /\boptional:\s*true\b/;

const METERED_CALL =
	/\b(?:embed|embedMany|generateText|streamText|generateObject|streamObject|generateImage|experimental_generateImage)\s*\(\s*\{/;
const FROM_AI_SDK = /from 'ai';/;
const RESERVES = /\breserve(?:Tokens|Generation|Embedding)\s*\(/;
const ADMITS = /\bcreateStepAdmission\s*\(/;
const count = (source: string, pattern: RegExp) => source.match(new RegExp(pattern.source, 'g'))?.length ?? 0;

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
	});
}

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const metered = ['src/lib/server', 'src/routes']
	.flatMap((dir) => sourceFiles(join(ROOT, dir)))
	.map((path) => relative(ROOT, path))
	.filter((path) => {
		const source = read(path);
		return FROM_AI_SDK.test(source) && METERED_CALL.test(source);
	})
	.sort();

describe('metered AI calls', () => {
	it('finds the call sites it knows (the scan works)', () => {
		expect(metered).toContain('src/lib/server/retrieval/embed.ts');
		expect(metered).toContain('src/lib/server/ai/chat-orchestrator.ts');
	});

	it.each(metered)('%s says how its calls are paid for', (path) => {
		expect(METERED_CALL_SITES[path], `${path} calls a model: add it to METERED_CALL_SITES`).toBeDefined();
	});

	it('lists no site that no longer calls a model', () => {
		expect(Object.keys(METERED_CALL_SITES).filter((path) => !metered.includes(path))).toEqual([]);
	});

	it.each(Object.entries(METERED_CALL_SITES))('%s shows its budget in its source', (path, budgeting) => {
		const source = read(path);
		switch (budgeting.kind) {
			case 'reserve':
				expect(source).toMatch(RESERVES);
				break;
			case 'step-admission':
				expect(source).toMatch(ADMITS);
				expect(count(source, /\badmittedSteps\s*\(/)).toBeGreaterThanOrEqual(count(source, /\bstreamText\s*\(\s*\{/));
				break;
			case 'exempt':
				expect(budgeting.reason.length).toBeGreaterThan(20);
				break;
		}
	});

	it.each(OPTIONAL_ONLY_SITES)('%s admits every metered call as optional work', (path) => {
		const source = read(path);
		expect(count(source, ADMISSION_CALL)).toBeGreaterThan(0);
		expect(count(source, OPTIONAL)).toBeGreaterThanOrEqual(count(source, ADMISSION_CALL));
	});

	it('names no route that calls the exempt recipe proposal', () => {
		const callers = sourceFiles(join(ROOT, 'src'))
			.map((path) => relative(ROOT, path))
			.filter((path) => path !== 'src/lib/server/pim/recipe-proposal.ts' && path !== 'src/lib/server/pim/index.ts')
			.filter((path) => /\bproposeRecipe\b/.test(read(path)));
		expect(callers).toEqual([]);
	});
});
