import { isFormulaError } from '#lib/desk/formula.ts';
import { relativeLinks } from '#lib/workspace/document-links.ts';
import type { LooseFile } from '#lib/workspace/loose-files.ts';
import { documentPathProblem } from '#lib/workspace/portable-path.ts';
import { readStructured } from '../structured-reading.ts';

/** What a person would stumble over: unusable names, dead links, files that open as text, formulas without a result. */
export async function stumblingBlocks(files: readonly LooseFile[]): Promise<string[]> {
	const paths = new Set(files.map(({ path }) => path));
	const issues: string[] = [];
	for (const { path, file } of files) {
		const text = await file.text();
		if (documentPathProblem(path)) issues.push(`${path}: name`);
		for (const link of relativeLinks(path, text))
			if (!link.path || !paths.has(link.path)) issues.push(`${path}: ${link.target}`);
		if (!path.endsWith('.json')) continue;
		const read = readStructured(path, text);
		if (read.as === 'text') issues.push(`${path}: ${read.reason}`);
		if (read.as !== 'grid') continue;
		for (const [label, { f, v }] of Object.entries(read.grid.cells))
			if (f && (v === null || (typeof v === 'string' && isFormulaError(v)))) issues.push(`${path}: ${label}`);
	}
	return issues;
}
