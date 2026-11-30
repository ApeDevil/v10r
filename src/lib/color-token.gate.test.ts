/**
 * COLOUR-TOKEN GATE (Stage 8D). Every presentation colour is a token in `src/app.css`; a literal
 * colour anywhere else in `src/` fails here, unless it is not a presentation colour at all and
 * is listed as such: palette definitions, data and visualization encodings, 3D materials,
 * sample content, measurement probes, and email (mail clients get no CSS variables).
 *
 * Found by `color-literals.ts` (CSS and markup by the Svelte parser, scripts by the TypeScript
 * parser), so comments and prose never count. Sources that ARE colour data are listed by path
 * (`COLOR_DATA_SOURCES`); a single literal elsewhere is listed by its identity
 * (`COLOR_LITERAL_EXCEPTIONS`). A listed identity that no longer occurs fails, so neither list
 * goes stale.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colorLiterals } from './color-literals';
import { COLOR_DATA_SOURCES, COLOR_LITERAL_EXCEPTIONS } from './color-token.exceptions';

const ROOT = process.cwd();

/** Never scanned: the token source, generated code, tests, the scanner's own patterns, and the
 * exception list (its identities quote the literals they excuse). */
function scanned(file: string): boolean {
	return (
		file !== 'src/app.css' &&
		!file.startsWith('src/lib/paraglide/') &&
		!/\.(test|spec)\.ts$/.test(file) &&
		!file.endsWith('.d.ts') &&
		file !== 'src/lib/color-literals.ts' &&
		file !== 'src/lib/color-token.exceptions.ts'
	);
}

function* sources(dir: string): Generator<string> {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* sources(path);
		else if (/\.(svelte|ts|js|css)$/.test(entry.name)) yield relative(ROOT, path);
	}
}

const found = [...sources(join(ROOT, 'src'))]
	.filter(scanned)
	.flatMap((file) => colorLiterals(readFileSync(join(ROOT, file), 'utf8'), file));

describe('colour literals in source', () => {
	it('every literal is a listed data source or a listed exception', () => {
		const excepted = new Set(COLOR_LITERAL_EXCEPTIONS.map((e) => e.id));
		const unlisted = found.filter((c) => !COLOR_DATA_SOURCES[c.file] && !excepted.has(c.id));
		expect(
			unlisted.map((c) => `${c.file}:${c.line} ${c.literal} (${c.context})  id ${c.id}`),
			'use a token from src/app.css (var(--color-…), bg-scrim, text-on-primary, --shadow-*); data colours go in color-token.exceptions.ts with a reason',
		).toEqual([]);
	});

	it('every listed exception still occurs (no stale entries)', () => {
		const ids = new Set(found.map((c) => c.id));
		expect(COLOR_LITERAL_EXCEPTIONS.filter((e) => !ids.has(e.id)).map((e) => e.id)).toEqual([]);
	});

	it("kind 'desk' is used only for files under src/lib/components/desk/", () => {
		const misplaced = COLOR_LITERAL_EXCEPTIONS.filter(
			(e) => e.kind === 'desk' && !e.id.startsWith('src/lib/components/desk/'),
		);
		expect(misplaced.map((e) => e.id)).toEqual([]);
	});

	it('every listed data source exists and still holds colours', () => {
		const files = new Set(found.map((c) => c.file));
		expect(Object.keys(COLOR_DATA_SOURCES).filter((file) => !files.has(file))).toEqual([]);
	});
});

describe('the scanner (controls)', () => {
	const svelte = (body: string) => colorLiterals(body, 'fixture.svelte').map((c) => c.literal);
	const script = (body: string) => colorLiterals(body, 'fixture.ts').map((c) => c.literal);

	it.each([
		['a hex in a style block', '<div></div><style>.x { color: #fff; }</style>', '#fff'],
		['a palette utility in a class', '<div class="fixed bg-black/50"></div>', 'bg-black/50'],
		['a named colour in a fill', '<svg></svg><style>text { fill: white; }</style>', 'white'],
		['a named fallback', '<p></p><style>p { color: var(--color-success, green); }</style>', 'green'],
		['an rgba shadow', '<p></p><style>p { box-shadow: 0 1px 2px rgba(0,0,0,.1); }</style>', 'rgba(0'],
		['a palette utility in an expression', "<div class={cn('text-white', x)}></div>", 'text-white'],
		['a colour in an inline style', '<div style="background: #123456"></div>', '#123456'],
	])('finds %s', (_label, source, literal) => {
		expect(svelte(source)).toContain(literal);
	});

	it('finds a hex colour string in a script', () => {
		expect(script("const accent = '#ff0000';")).toEqual(['#ff0000']);
	});

	it.each([
		['an issue number in a CSS comment', '<p></p><style>/* SvelteKit #9785 */ p { color: var(--color-fg); }</style>'],
		['prose with a number sign', '<p aria-label="Invoice #1042">x</p>'],
		['a token reference', '<p></p><style>p { color: var(--color-fg); }</style>'],
		[
			'a colour mix of tokens',
			'<p></p><style>p { background: color-mix(in srgb, var(--color-primary) 30%, transparent); }</style>',
		],
		['currentColor', '<p></p><style>p { fill: currentColor; }</style>'],
		['a token whose name holds a colour word', '<p></p><style>p { color: var(--color-on-media); }</style>'],
		['an HTML comment', '<!-- bg-black/50 #fff --><p></p>'],
	])('ignores %s', (_label, source) => {
		expect(svelte(source)).toEqual([]);
	});

	it('ignores issue numbers in script comments and prose strings', () => {
		expect(script("// Issue #2252\nconst label = 'Invoice #1042';")).toEqual([]);
	});
});
