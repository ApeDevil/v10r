/**
 * NAMING GATE.
 *
 * `docs/naming.md` is the vocabulary; this file is what stops it from becoming a wish. Each
 * entry below is a term the codebase used to carry for a concept it no longer names — the
 * residue of a rename that reached the schema or the route but not the rest of the tree.
 * A reintroduction fails here, naming the replacement, rather than surviving review because
 * the old word still looked plausible in its neighbourhood.
 *
 * The retired terms are read from `docs/naming.md` ("Retired terms the gate enforces"), the one
 * authority; this file owns the matching, not the list.
 *
 * Scope is deliberately narrow. This gate owns RETIRED terms, not style: it cannot tell you
 * whether a new name is good, only that an old one came back. Words the repo keeps on
 * purpose — `lane` for the analytics two-lane model, `provider` for AI vendors, `RAG` as the
 * industry term in external-facing tool copy — are listed as exemptions with their reason,
 * so the exemption list reads as the argument for keeping them.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

interface RetiredTerm {
	/** The term as it would reappear. Matched case-sensitively, on word boundaries. */
	term: string;
	/** What to use instead — printed in the failure so the fix needs no lookup. */
	use: string;
	/** Files besides `docs/naming.md` allowed to keep it, repo-relative, each with the reason in `why`. */
	allow: string[];
	why: string;
}

/**
 * The retired terms, read from the canonical authority: the "Retired terms the gate enforces" table
 * of `docs/naming.md` (POE Slice 7; this file used to keep its own copy, and the doc claimed it
 * enforced the doc). A section that is missing, or a row that does not parse, is a FAILED read and
 * throws; it never reads as an empty list.
 */
const AUTHORITY = 'docs/naming.md';
const SECTION = '## Retired terms the gate enforces';

function parseRetiredTerms(markdown: string): { terms: RetiredTerm[]; declaredExemptions: number } {
	const start = markdown.indexOf(`\n${SECTION}\n`);
	if (start < 0) throw new Error(`${AUTHORITY}: no "${SECTION}" section`);
	const next = markdown.indexOf('\n## ', start + SECTION.length + 2);
	const body = markdown.slice(start, next < 0 ? undefined : next);
	const count = /Exemptions outside this file: \*\*(\d+)\*\*\./.exec(body);
	if (!count) throw new Error(`${AUTHORITY}: the section does not state "Exemptions outside this file: **N**."`);
	const lines = body.split('\n').filter((line) => line.startsWith('|'));
	if (lines[0]?.replace(/\s/g, '') !== '|Retiredterm|Useinstead|Mayalsoappearin|Why|')
		throw new Error(`${AUTHORITY}: the table header must be | Retired term | Use instead | May also appear in | Why |`);
	const terms = lines.slice(2).map((line, index) => {
		const cells = line
			.slice(1, -1)
			.split(/(?<!\\)\|/)
			.map((cell) => cell.trim().replace(/\\\|/g, '|'));
		const term = /^`([^`]+)`$/.exec(cells[0] ?? '')?.[1];
		if (cells.length !== 4 || !term || !cells[1])
			throw new Error(`${AUTHORITY}: retired-term row ${index + 1} does not parse: ${line}`);
		const allow = cells[2] === '—' ? [] : [...cells[2].matchAll(/`([^`]+)`/g)].map((match) => match[1]);
		return { term, use: cells[1], allow, why: cells[3] === '—' ? '' : cells[3] };
	});
	return { terms, declaredExemptions: Number(count[1]) };
}

const { terms: RETIRED, declaredExemptions: DECLARED_EXEMPTIONS } = parseRetiredTerms(
	readFileSync(join(ROOT, AUTHORITY), 'utf8'),
);

/**
 * Exported type names allowed to be declared in more than one file, with the reason. Every
 * other duplicate is the failure mode this audit found repeatedly: a second declaration of a
 * shape that already exists, which then drifts from the original in silence.
 */
const DUPLICATE_DECLARATIONS_ALLOWED: Record<string, string> = {
	// `db/index.ts` re-derives it from the live client so CLI consumers can type a handle
	// without importing `$app/env/private`. Both files say so.
	Database: 'deliberate re-derivation, commented in both files',
	// Per-domain outcome shapes with different fields, following the `<Concept>Result`
	// convention. Documents vs images ingest nothing alike.
	IngestResult: 'per-domain result shape, distinct fields',
};

const EXPORTED_TYPE = /^export (?:type|interface|class|enum) ([A-Z][A-Za-z0-9_]*)\b/gm;

/**
 * Exported functions and constants allowed to share a name, with the reason. Unlike the type
 * list above, most entries here are deliberate PARALLELISM rather than accident: the same
 * word applied to the same operation across sibling modules is what makes the set readable.
 * An entry earns its place by naming why the repetition is the point.
 */
const DUPLICATE_VALUES_ALLOWED: Record<string, string> = {
	// Policy belongs to its domain: every `server/[domain]/config.ts` names its own window,
	// ceiling and key prefix. Sharing the names across domains is the pattern that replaced
	// the god-constants module; collapsing them would re-introduce it.
	RATE_LIMIT_MAX: 'per-domain policy in [domain]/config.ts',
	RATE_LIMIT_WINDOW: 'per-domain policy in [domain]/config.ts',
	RATE_LIMIT_PREFIX: 'per-domain policy in [domain]/config.ts',
	WRITE_RATE_LIMIT_MAX: 'per-domain policy — http/ is the default, blog/ overrides it',
	WRITE_RATE_LIMIT_WINDOW: 'per-domain policy — http/ is the default, blog/ overrides it',
	MAX_UPLOAD_SIZE: 'per-domain policy — 2 MB for R2 objects, 8 MB for images',
	// Three showcase backends demonstrating one operation. The shared verb is what lets a
	// reader move between /showcases/db/{graph,storage,cache}/connection without relearning.
	verifyConnection: 'one operation, three backend showcases — the parallel vocabulary is the point',
	// Each marks ITS OWN entity terminal. They never meet in one module.
	markFailed: 'per-domain terminal transition, on unrelated entities',
};

const EXPORTED_VALUE = /^export (?:async function|function|const) ([A-Za-z_][A-Za-z0-9_]*)\b/gm;

/**
 * Acronyms the repo writes as words inside a mixed-case name: `AiError`, not `AIError`.
 * The convention was already the majority (`AiSurface`, `AiLayerId`, `McpCallLog`,
 * `RetrieverId`) but `AIError` sat one import away from `SimulateAiError`, which is how a
 * reader learns there are two spellings and guesses wrong. SCREAMING_SNAKE constants are a
 * different casing system — `AI_PAGE_SIZE` is untouched.
 */
const WORD_CASED_ACRONYMS = ['AI', 'RAG', 'MCP', 'API', 'URL', 'URI', 'HTTP', 'JSON', 'SQL', 'CSS', 'HTML', 'SSE'];

/** `rag` is retired vocabulary, so it is not merely mis-cased — it must not appear at all. */
const RETIRED_ACRONYMS = ['RAG', 'Rag'];

/** Split an identifier into camelCase / snake_case segments: `getAllRagEntities` → All, Rag, Entities. */
function nameSegments(name: string): string[] {
	return name.split('_').flatMap((part) => part.match(/[A-Z]+(?![a-z])|[A-Z][a-z0-9]*|[a-z0-9]+/g) ?? []);
}

function isScreamingSnake(name: string): boolean {
	return !/[a-z]/.test(name);
}

/** The acronyms a mixed-case name shouts; none for SCREAMING_SNAKE, a different casing system. */
function shoutedAcronyms(name: string): string[] {
	if (isScreamingSnake(name)) return [];
	return nameSegments(name).filter((segment) => WORD_CASED_ACRONYMS.includes(segment));
}

function declaredNames(source: string): string[] {
	return [
		...[...source.matchAll(EXPORTED_TYPE)].map((match) => match[1]),
		...[...source.matchAll(EXPORTED_VALUE)].map((match) => match[1]),
	];
}

/**
 * i18n key namespaces. The key space is flat and global, so an unprefixed key is a name
 * squatting on a common English word: `greeting`, `sample_text` and `section_formatting`
 * belonged to /showcases/i18n and would have silently answered for any later page that
 * reached for the same word.
 */
const I18N_AREAS = [
	'account',
	'admin',
	'ai',
	'assurance',
	'attributes',
	'auth',
	'blog',
	'ced',
	'composites',
	'consent',
	'credits',
	'docs',
	'errors',
	'feedback',
	'footer',
	'garden',
	'home',
	'nav',
	'notif',
	'pair',
	'perf',
	'primitives',
	'pwa',
	'scale',
	'session',
	'shell',
	'showcase',
	'studio',
	'viz',
	'workflow',
];

/**
 * Files whose export names SvelteKit chooses, not us: routes (`load`, `GET`, `actions`), the
 * hooks (`handle`, `handleError` — the same name on the server and the client by contract) and
 * the param matchers (`params`). Plus wasm-bindgen's generated glue, which is nobody's vocabulary.
 */
function isFrameworkContract(file: string): boolean {
	return (
		file.startsWith('src/routes/') ||
		file === 'src/params.ts' ||
		file.startsWith('src/hooks.') ||
		file.startsWith('src/lib/wasm/kernel/') ||
		file.startsWith('scripts/')
	);
}

/**
 * Filenames that name a bucket instead of a responsibility. Each one this audit found was
 * holding unrelated things precisely because the name permitted it — `admin/helpers.ts` had
 * audit context and an analytics range parser in it, and `notifications/service.ts` was a
 * single-method object around what is now `sendNotification`.
 *
 * The directory `#lib/utils/` is deliberately NOT covered: it is a shelf of small, sharply
 * named leaves (`cn.ts`, `safe-path.ts`, `xml.ts`), and the file names carry the meaning.
 */
const GENERIC_FILENAMES = [
	'utils.ts',
	'helpers.ts',
	'misc.ts',
	'common.ts',
	'core.ts',
	'data.ts',
	'manager.ts',
	'service.ts',
	'handler.ts',
	'shared.ts',
	'constants.ts',
	'stuff.ts',
];

/** A file is a bucket when its last path segment is one of the generic names. */
function isBucketFilename(file: string): boolean {
	return GENERIC_FILENAMES.some((generic) => file.endsWith(`/${generic}`));
}

/** `<Name>DTO` types: the repo says `Public<Name>` for a sanitized client-facing shape. */
const DTO_SUFFIX = /\b[A-Z][A-Za-z0-9]*DTO\b/;

/** i18n key prefixes retired with the route areas that used to justify them. */
const RETIRED_KEY_PREFIXES: Array<{ prefix: string; use: string }> = [{ prefix: 'app_', use: 'account_' }];
// `notif_*` is NOT listed. Those key names are stored data: `notifications.message_key`
// holds them and `renderNotification` resolves the row's value against the Paraglide
// registry at send time, so renaming the keys would blank every notification already in
// the table. The abbreviation stays until a data migration is worth its own decision.

const SCANNED_ROOTS = ['src', 'scripts', 'mcp', 'pattern-library', 'docs'];
const SCANNED_EXTENSIONS = ['.ts', '.svelte', '.md'];

function sourceFiles(): string[] {
	const out: string[] = [];
	const visit = (dir: string) => {
		for (const entry of readdirSync(dir)) {
			const absolute = join(dir, entry);
			const file = relative(ROOT, absolute).split('\\').join('/');
			// Generated: Paraglide is recompiled from messages/, docs/pattern-library/ from the
			// registry. Both mirror their source, so gating them would report the same drift twice.
			if (entry === 'paraglide' || file === 'docs/pattern-library') continue;
			if (entry === 'node_modules' || entry.startsWith('.')) continue;
			if (statSync(absolute).isDirectory()) {
				visit(absolute);
			} else if (SCANNED_EXTENSIONS.some((extension) => entry.endsWith(extension))) {
				// This file names every retired term on purpose.
				if (entry !== 'naming.gate.test.ts') out.push(file);
			}
		}
	};
	for (const root of SCANNED_ROOTS) visit(join(ROOT, root));
	return out.sort();
}

const FILES = sourceFiles();
/** Declaration-shaped checks read code only: a doc's example block is not a declaration. */
const CODE_FILES = FILES.filter((file) => !file.endsWith('.md'));

describe('naming gate', () => {
	// Sentinel: a broken glob would make every assertion below vacuously pass.
	it('reads the source tree', () => {
		expect(FILES.length).toBeGreaterThan(1000);
	});

	it('reads the retired terms from the naming authority (a vanished table is a failure, not a pass)', () => {
		expect(RETIRED.length).toBeGreaterThan(20);
		expect(new Set(RETIRED.map((r) => r.term)).size, 'a term listed twice').toBe(RETIRED.length);
	});

	for (const { term, use, allow } of RETIRED) {
		it(`does not reintroduce "${term}" (use ${use})`, () => {
			const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
			const offenders = FILES.filter(
				(file) => file !== AUTHORITY && !allow.includes(file) && pattern.test(readFileSync(join(ROOT, file), 'utf8')),
			);
			expect(offenders, `${term} → ${use} (or list the file with its reason in ${AUTHORITY})`).toEqual([]);
		});
	}

	it('every exemption is still needed: the file exists and still contains the term', () => {
		const stale: string[] = [];
		for (const { term, allow } of RETIRED) {
			const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
			for (const file of allow) {
				let text = '';
				try {
					text = readFileSync(join(ROOT, file), 'utf8');
				} catch {
					stale.push(`${term}: ${file} is gone`);
					continue;
				}
				if (!pattern.test(text)) stale.push(`${term}: ${file} no longer uses it`);
			}
		}
		expect(stale, `drop these exemptions from ${AUTHORITY}`).toEqual([]);
	});

	it('every exemption carries a reason, and the count stated in the authority is the count listed', () => {
		const unexplained = RETIRED.filter((r) => r.allow.length > 0 && !r.why).map((r) => r.term);
		expect(unexplained).toEqual([]);
		const listed = RETIRED.reduce((total, r) => total + r.allow.length, 0);
		expect(listed, `${AUTHORITY} states ${DECLARED_EXEMPTIONS} exemptions; adding one means stating it`).toBe(
			DECLARED_EXEMPTIONS,
		);
	});

	describe('the authority parser refuses what it cannot read', () => {
		const table = (rows: string, count = 0) =>
			`# x\n\n${SECTION}\n\nExemptions outside this file: **${count}**.\n\n| Retired term | Use instead | May also appear in | Why |\n|---|---|---|---|\n${rows}\n\n## Next\n`;
		it('a missing section, header or count throws', () => {
			expect(() => parseRetiredTerms('# nothing here')).toThrow(/no "## Retired terms/);
			expect(() => parseRetiredTerms(`\n${SECTION}\n\n| a | b |\n`)).toThrow(/Exemptions outside/);
			expect(() => parseRetiredTerms(table('').replace('Use instead', 'Instead'))).toThrow(/header/);
		});
		it('a row without a backticked term or a replacement throws', () => {
			expect(() => parseRetiredTerms(table('| old | new | — | — |'))).toThrow(/row 1 does not parse/);
			expect(() => parseRetiredTerms(table('| `old` |  | — | — |'))).toThrow(/row 1 does not parse/);
		});
		it('the matcher catches a planted term and spares a longer identifier', () => {
			const planted = RETIRED.find((r) => r.term === 'NotificationService');
			expect(planted).toBeDefined();
			const pattern = new RegExp(`\\b${planted?.term}\\b`);
			expect(pattern.test('const x: NotificationService = make();')).toBe(true);
			expect(pattern.test('interface INotificationService {}')).toBe(false);
		});
		it('reads terms, exemptions and escaped pipes', () => {
			const { terms, declaredExemptions } = parseRetiredTerms(
				table('| `old` | new \\| newer | `docs/a.md`, `docs/b.md` | they record it |', 2),
			);
			expect(declaredExemptions).toBe(2);
			expect(terms).toEqual([
				{ term: 'old', use: 'new | newer', allow: ['docs/a.md', 'docs/b.md'], why: 'they record it' },
			]);
		});
	});

	/**
	 * The check that found most of what this refactor fixed: `Session`, `feedbackSchema`,
	 * `Registry`, `ChatMessage`, `CycleInput`, `MetadataFieldKey` were all a second
	 * declaration of an existing shape rather than an import of it.
	 */
	it('declares each exported type name in exactly one file', () => {
		const where = new Map<string, string[]>();
		for (const file of CODE_FILES) {
			if (file.endsWith('.test.ts')) continue;
			const source = readFileSync(join(ROOT, file), 'utf8');
			for (const match of source.matchAll(EXPORTED_TYPE)) {
				const name = match[1];
				if (Object.hasOwn(DUPLICATE_DECLARATIONS_ALLOWED, name)) continue;
				where.set(name, [...(where.get(name) ?? []), file]);
			}
		}
		const duplicated = [...where]
			.filter(([, files]) => files.length > 1)
			.map(([name, files]) => `${name}: ${files.join(', ')}`);
		expect(duplicated, 'import the existing declaration instead of re-declaring it').toEqual([]);
	});

	it('every duplicate-declaration allowance is still duplicated', () => {
		const counts = new Map<string, number>();
		for (const file of CODE_FILES) {
			if (file.endsWith('.test.ts')) continue;
			for (const match of readFileSync(join(ROOT, file), 'utf8').matchAll(EXPORTED_TYPE)) {
				counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
			}
		}
		const stale = Object.keys(DUPLICATE_DECLARATIONS_ALLOWED).filter((name) => (counts.get(name) ?? 0) < 2);
		expect(stale, 'drop the allowance — the duplicate is gone').toEqual([]);
	});

	it('uses Public<Name>, not <Name>DTO, for client-facing projections', () => {
		const offenders = CODE_FILES.filter((file) => DTO_SUFFIX.test(readFileSync(join(ROOT, file), 'utf8')));
		expect(offenders).toEqual([]);
	});

	for (const { prefix, use } of RETIRED_KEY_PREFIXES) {
		it(`no i18n key starts with "${prefix}" (use ${use})`, () => {
			const messages = JSON.parse(readFileSync(join(ROOT, 'messages/en.json'), 'utf8')) as Record<string, unknown>;
			const offenders = Object.keys(messages).filter((key) => key.startsWith(prefix));
			expect(offenders).toEqual([]);
		});
	}

	/**
	 * The member area is `account` everywhere: the route, the API group and the i18n prefix.
	 * `/api/me` was the last place still calling it something else.
	 */
	it('does not reintroduce /api/me', () => {
		const offenders = FILES.filter((file) => /\/api\/me\b/.test(readFileSync(join(ROOT, file), 'utf8')));
		expect(offenders).toEqual([]);
	});

	/**
	 * Same rule as the type check, for functions and constants. The second round of the audit
	 * found `iconSize` here — a design token map and a sidebar width calculation sharing one
	 * name — and `formatDate`, which had six implementations, three of them locale-blind in a
	 * trilingual app because nothing said the canonical one already existed.
	 */
	it('declares each exported function and constant in exactly one file', () => {
		const where = new Map<string, string[]>();
		for (const file of CODE_FILES) {
			if (file.endsWith('.test.ts') || file.endsWith('.d.ts')) continue;
			if (isFrameworkContract(file)) continue;
			for (const match of readFileSync(join(ROOT, file), 'utf8').matchAll(EXPORTED_VALUE)) {
				const name = match[1];
				if (Object.hasOwn(DUPLICATE_VALUES_ALLOWED, name)) continue;
				where.set(name, [...(where.get(name) ?? []), file]);
			}
		}
		const duplicated = [...where]
			.filter(([, files]) => files.length > 1)
			.map(([name, files]) => `${name}: ${files.join(', ')}`);
		expect(duplicated, 'import the existing export, or say what makes this one different').toEqual([]);
	});

	it('every duplicate-value allowance is still duplicated', () => {
		const counts = new Map<string, number>();
		for (const file of CODE_FILES) {
			if (file.endsWith('.test.ts') || file.endsWith('.d.ts')) continue;
			if (isFrameworkContract(file)) continue;
			for (const match of readFileSync(join(ROOT, file), 'utf8').matchAll(EXPORTED_VALUE)) {
				counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
			}
		}
		const stale = Object.keys(DUPLICATE_VALUES_ALLOWED).filter((name) => (counts.get(name) ?? 0) < 2);
		expect(stale, 'drop the allowance — the duplicate is gone').toEqual([]);
	});

	it('no file is named for a bucket instead of a responsibility', () => {
		const offenders = CODE_FILES.filter(isBucketFilename);
		expect(offenders, 'name the file for what it owns').toEqual([]);
	});

	it('spells an acronym as a word inside a mixed-case name', () => {
		const offenders: string[] = [];
		for (const file of CODE_FILES) {
			for (const name of declaredNames(readFileSync(join(ROOT, file), 'utf8'))) {
				const shouting = shoutedAcronyms(name);
				if (shouting.length > 0) offenders.push(`${name} (${file}) — write ${shouting.join(', ')} as a word`);
			}
		}
		expect(offenders, 'AiError, not AIError').toEqual([]);
	});

	/**
	 * PLANTED VIOLATIONS. A gate run on a clean tree passes whether its matcher works or not,
	 * so each matcher is also run on names it must catch and names it must spare. The
	 * fixtures are literal on purpose: deriving them from `GENERIC_FILENAMES` or
	 * `WORD_CASED_ACRONYMS` would shrink with the list and catch nothing
	 * (docs/blueprint/code-garden/research.md, E7).
	 */
	describe('planted violations', () => {
		const BUCKET_FILES = [
			'src/lib/server/notifications/service.ts',
			'src/lib/server/admin/helpers.ts',
			'src/lib/server/blog/utils.ts',
			'src/lib/server/ai/constants.ts',
			'src/lib/server/jobs/shared.ts',
			'src/lib/server/mcp/core.ts',
			'src/lib/server/http/handler.ts',
			'scripts/ship/misc.ts',
		];
		const RESPONSIBILITY_FILES = [
			'src/lib/server/notifications/send-notification.ts',
			'src/lib/server/ai/user-service.ts',
			'src/lib/server/blog/shared-drafts.ts',
			'src/lib/utils/cn.ts',
		];

		it('catches a bucket filename anywhere in the tree, by its last segment', () => {
			expect(BUCKET_FILES.filter((file) => !isBucketFilename(file))).toEqual([]);
		});

		it('spares a filename that only contains a bucket word', () => {
			expect(RESPONSIBILITY_FILES.filter(isBucketFilename)).toEqual([]);
		});

		const SHOUTED = [
			'AIError',
			'RAGIndex',
			'MCPClient',
			'createMCPServer',
			'APIRoute',
			'parseURL',
			'URIScheme',
			'HTTPStatus',
			'toJSON',
			'SQLQuery',
			'CSSToken',
			'HTMLBlock',
			'SSEStream',
		];
		const WORD_CASED = ['AiError', 'McpClient', 'createMcpServer', 'parseUrl', 'MCP_TIMEOUT_MS', 'AI_PAGE_SIZE'];

		it('catches every listed acronym shouted inside a mixed-case name', () => {
			expect(SHOUTED.filter((name) => shoutedAcronyms(name).length === 0)).toEqual([]);
		});

		it('spares word-cased acronyms and SCREAMING_SNAKE constants', () => {
			expect(WORD_CASED.filter((name) => shoutedAcronyms(name).length > 0)).toEqual([]);
		});
	});

	it('names no declaration after the retired `rag` vocabulary', () => {
		const offenders: string[] = [];
		for (const file of CODE_FILES) {
			for (const name of declaredNames(readFileSync(join(ROOT, file), 'utf8'))) {
				if (nameSegments(name).some((segment) => RETIRED_ACRONYMS.includes(segment))) {
					offenders.push(`${name} (${file})`);
				}
			}
		}
		expect(offenders, 'the pipeline is `retrieval`').toEqual([]);
	});

	it('gives every i18n key a namespace', () => {
		const keys = Object.keys(JSON.parse(readFileSync(join(ROOT, 'messages/en.json'), 'utf8')) as object);
		const offenders = keys.filter((key) => !key.startsWith('$') && !I18N_AREAS.includes(key.split('_')[0]));
		expect(offenders, 'prefix the key with its area — the key space is flat and global').toEqual([]);
	});

	/** The package scripts are vocabulary too — `db:rag-*` outlived the schema it named. */
	it('no package script names a retired subsystem', () => {
		const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
		const offenders = Object.keys(pkg.scripts).filter((name) => /\brag\b/.test(name));
		expect(offenders, 'the pipeline is `retrieval`').toEqual([]);
	});
});
describe('test lane naming', () => {
	/**
	 * `vitest.config.ts` splits the suite into a fast `unit` lane and a `db` lane purely by
	 * filename. A database suite that misses the suffix lands in the fast lane, where it
	 * boots PGlite under a 5s budget and fails as a timeout far from its cause — so the
	 * mapping is an executable invariant rather than a list somebody maintains.
	 */
	it('names every suite that boots a test database *.pglite.test.ts', () => {
		const offenders = FILES.filter(
			(file) =>
				file.endsWith('.test.ts') &&
				!file.endsWith('.pglite.test.ts') &&
				readFileSync(join(ROOT, file), 'utf8').includes('createTestDb'),
		);
		expect(offenders, 'these belong in the `db` vitest project — rename them *.pglite.test.ts').toEqual([]);
	});

	it('finds the pglite suites (guards against a scan that matches nothing)', () => {
		expect(FILES.filter((f) => f.endsWith('.pglite.test.ts')).length).toBeGreaterThan(10);
	});
});

/**
 * Frontend state files (Stage 8D, F-7). A `.svelte.ts` module under `src/lib/components/` or
 * `src/routes/` is feature-owned state and says so with `.state.svelte.ts`, or it is a reactive
 * adapter (a rune wrapper around a browser or render API) listed here with its reason. The Desk
 * keeps its names until its refactor (D-14). `docs/blueprint/state.md`, "State conventions".
 */
const REACTIVE_ADAPTERS: Readonly<Record<string, string>> = {
	'src/lib/components/3d/composition/theme-colors.svelte.ts': 'reads resolved theme colours for three.js materials',
	'src/lib/components/composites/generative-surface/signal-reader.svelte.ts': 'wraps a surface signal as a rune',
};

describe('frontend state file naming', () => {
	const walk = (dir: string): string[] =>
		readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
			e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
		);
	const stateFiles = ['src/lib/components', 'src/routes']
		.flatMap(walk)
		.filter((f) => f.endsWith('.svelte.ts') && !f.endsWith('.test.ts') && !f.includes('/desk/'));

	it('finds component and route state files (guards against a scan that matches nothing)', () => {
		expect(stateFiles.length).toBeGreaterThan(5);
	});

	it('every component or route .svelte.ts is *.state.svelte.ts or a listed reactive adapter', () => {
		const loose = stateFiles.filter((f) => !f.endsWith('.state.svelte.ts') && !(f in REACTIVE_ADAPTERS));
		expect(loose, 'rename to <concept>.state.svelte.ts, or list it as a reactive adapter with its reason').toEqual([]);
	});

	it('no stale adapter entries', () => {
		expect(Object.keys(REACTIVE_ADAPTERS).filter((f) => !stateFiles.includes(f))).toEqual([]);
	});

	it('client state is not named "session" outside the auth session and the Desk', () => {
		const named = [...stateFiles, ...walk('src/lib/state')].filter(
			(f) => /session/i.test(f.split('/').pop() ?? '') && !f.includes('/desk/'),
		);
		// The auth session store, and the Desk's two registries that live in state/ (D-14: they move with the refactor).
		expect(
			named.filter((f) => !/state\/session\.svelte|desk-bot-session-registry|document-sessions|\.test\.ts$/.test(f)),
		).toEqual([]);
	});
});

/**
 * Frontend vocabulary and placement (Stage 8D, F-1, F-15, F-16). `panel` is a Desk dock leaf,
 * `View` is the MCP Apps View, and a route directory holds only SvelteKit `+*` files and
 * `_`-prefixed folders (`_components/`, `_sections/`, `_state/`). `docs/naming.md`, "Frontend
 * vocabulary"; `docs/codebase-organization.md`, "Routes".
 */
const MCP_APP_VIEW_COMPONENTS: Readonly<Record<string, string>> = {
	// None today: MCP App Views are built HTML under `#lib/server/mcp/apps/`, not Svelte components.
};

describe('frontend vocabulary and placement', () => {
	const svelteFiles = FILES.filter((f) => f.endsWith('.svelte'));
	const basename = (f: string) => f.split('/').pop() ?? '';
	const isDesk = (f: string) => f.startsWith('src/lib/components/desk/');

	it('finds Svelte components and route files (guards against a scan that matches nothing)', () => {
		expect(svelteFiles.length).toBeGreaterThan(100);
		expect(svelteFiles.filter((f) => f.startsWith('src/routes/')).length).toBeGreaterThan(50);
		expect(svelteFiles.filter((f) => isDesk(f) && basename(f).endsWith('Panel.svelte')).length).toBeGreaterThan(0);
	});

	it('no *Panel.svelte outside the Desk (name it for what it shows)', () => {
		const offenders = svelteFiles.filter((f) => basename(f).endsWith('Panel.svelte') && !isDesk(f));
		expect(
			offenders,
			'`panel` is the Desk dock leaf; rename by role (Summary, Details, Controls, List, Section)',
		).toEqual([]);
	});

	it('no *View.svelte outside the Desk unless it is an MCP App View', () => {
		const offenders = svelteFiles.filter(
			(f) => basename(f).endsWith('View.svelte') && !isDesk(f) && !(f in MCP_APP_VIEW_COMPONENTS),
		);
		expect(offenders, '`View` is the MCP Apps View; a page body is an Editor, a page or a section').toEqual([]);
	});

	it('no stale MCP App View entries', () => {
		expect(Object.keys(MCP_APP_VIEW_COMPONENTS).filter((f) => !svelteFiles.includes(f))).toEqual([]);
	});

	it('no .svelte file sits loose in a route directory', () => {
		const loose = svelteFiles.filter(
			(f) =>
				f.startsWith('src/routes/') &&
				!basename(f).startsWith('+') &&
				!f
					.split('/')
					.slice(0, -1)
					.some((segment) => segment.startsWith('_')),
		);
		expect(loose, "move into the route's `_components/` (parts) or `_sections/` (page sections)").toEqual([]);
	});
});
