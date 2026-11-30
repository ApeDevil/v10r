/**
 * COMMAND-FORM GATE (Stage 8D, F-10).
 *
 * A form action that names its target (`id`, `userId`, `key`, …) reads it through
 * `commandFields` / `readCommandFields` (`./command-form.ts`), or through `superValidate` when
 * the form is structured. A cast (`get('id') as string`, `String(fd.get('id') ?? '')`) turns a
 * missing field into `null` passed on as a string, or into the string "null", and the action
 * runs against it. `docs/blueprint/forms.md` ("Three responsibilities, one approach each").
 *
 * A TEXTUAL gate over the adapters: every `+page.server.ts` and `+server.ts` under
 * `src/routes/` is scanned line by line for the two cast shapes below. Comment lines are
 * skipped; nothing else is parsed. No exception list: a free-text field reads as
 * `typeof v === 'string' ? v : ''`, which the gate does not flag.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const ROUTES_ROOT = join(ROOT, 'src/routes');

/** `x.get('id') as string` and `String(x.get('id')…`: a FormData read cast instead of checked. */
const CAST_PATTERNS = [/\.get\(\s*['"][\w-]+['"]\s*\)\s+as\s+string/, /String\(\s*\w+\.get\(\s*['"][\w-]+['"]\s*\)/];

const isComment = (line: string) => /^\s*(\/\/|\/?\*)/.test(line);

/** The 1-based line numbers of `source` that hold a FormData target cast. */
function castLines(source: string): number[] {
	return source
		.split('\n')
		.flatMap((line, index) =>
			!isComment(line) && CAST_PATTERNS.some((pattern) => pattern.test(line)) ? [index + 1] : [],
		);
}

function adapterFiles(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir)) {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) adapterFiles(path, out);
		else if (entry === '+page.server.ts' || entry === '+server.ts') out.push(path);
	}
	return out;
}

describe('command-form gate', () => {
	describe('cast detection', () => {
		it.each([
			"const id = formData.get('id') as string;",
			"const name = (formData.get('name') as string)?.trim();",
			"const id = String(fd.get('id') ?? '');",
			"const key = form.get( 'delivery_id' )  as  string;",
		])('flags %s', (line) => {
			expect(castLines(line)).toEqual([1]);
		});

		it.each([
			"const command = commandFields(fd, ['id']);",
			"const command = await readCommandFields(request, ['documentId']);",
			"const note = fd.get('note');",
			"const reason = typeof value === 'string' ? value : '';",
			"// never write get('id') as string here",
			" * the old `String(fd.get('id') ?? '')` read",
		])('passes %s', (line) => {
			expect(castLines(line)).toEqual([]);
		});
	});

	it('no route adapter casts a FormData read', () => {
		const offenders = adapterFiles(ROUTES_ROOT).flatMap((file) =>
			castLines(readFileSync(file, 'utf8')).map((line) => `${relative(ROOT, file)}:${line}`),
		);
		expect(offenders, 'read targets with commandFields (server-authoritative) or superValidate (structured)').toEqual(
			[],
		);
	});
});
