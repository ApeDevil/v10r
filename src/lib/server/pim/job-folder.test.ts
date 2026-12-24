import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readWorkbookTable } from './sheet-workbook';

const PIM = resolve('scripts/pim/sheet.ts');
const fixture = (name: string) => readFileSync(resolve('src/lib/server/pim/fixtures', name), 'utf8');

let folder: string;

function pim(...args: string[]) {
	const { status, stdout, stderr } = spawnSync('bun', [PIM, ...args], { cwd: folder, encoding: 'utf8' });
	return { status, stdout, stderr };
}

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'pim-job-'));
	expect(pim('example', '.').status).toBe(0);
	writeFileSync(join(folder, 'recipe.json'), fixture('supplier-recipe.json'));
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('pim over a job folder outside any repository', () => {
	it('leaves the export alone and gives every run its own folder with the recipe and target it used', async () => {
		const first = JSON.parse(pim('run', '.').stdout);
		expect(first.check.issues.map((i: { column: string }) => i.column).sort()).toEqual(['brand', 'gtin', 'weight']);
		expect(pim('run', '.').status).toBe(1);

		const runs = readdirSync(join(folder, 'output'));
		expect(runs).toHaveLength(2);
		for (const run of runs) {
			expect(readdirSync(join(folder, 'output', run)).sort()).toEqual([
				'recipe.json',
				'supplier-sheet-review.xlsx',
				'target.json',
			]);
		}
		expect(readFileSync(join(folder, 'supplier-sheet.csv'), 'utf8')).toBe(fixture('supplier-sheet.csv'));

		const review = readFileSync(join(folder, first.out));
		const products = await readWorkbookTable(new Uint8Array(review).buffer, 'products');
		expect(products[1].slice(0, 2)).toEqual(['A-1001', '0012345678905']);
	});

	it('writes no .csv while a row fails, because a .csv cannot say which', () => {
		const run = pim('run', '.', '--out', 'import.csv');
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('1 row(s) fail the target');
		expect(readdirSync(folder)).not.toContain('import.csv');
	});

	it('says when nothing was checked, and ends clean', () => {
		rmSync(join(folder, 'target.json'));
		const run = pim('run', '.');
		expect(run.status).toBe(0);
		expect(JSON.parse(run.stdout).check).toMatch(/^not run/);
	});

	it('refuses a recipe with an imagined column before it writes anything', () => {
		writeFileSync(join(folder, 'recipe.json'), '{"ops":[{"op":"trim","columns":["Beschreibung"]}]}');
		const run = pim('run', '.');
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('"Beschreibung" is not a column');
		expect(readdirSync(folder)).not.toContain('output');
	});

	it('refuses an --out file that already exists, the export itself included', () => {
		const run = pim('run', 'supplier-sheet.csv', '--recipe', 'recipe.json', '--out', 'supplier-sheet.csv');
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('never overwrites');
		expect(readFileSync(join(folder, 'supplier-sheet.csv'), 'utf8')).toBe(fixture('supplier-sheet.csv'));
	});

	it('reads what Windows programs save: a Windows-1252 export and a recipe with a byte order mark', () => {
		writeFileSync(join(folder, 'supplier-sheet.csv'), fixture('supplier-sheet.csv'), 'latin1');
		writeFileSync(join(folder, 'recipe.json'), `\uFEFF${fixture('supplier-recipe.json')}`);
		const run = pim('run', '.');
		expect(run.stderr).toBe('');
		expect(JSON.parse(run.stdout).check.rowsWithIssues).toBe(1);
	});
});
