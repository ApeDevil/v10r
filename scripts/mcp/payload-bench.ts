import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface RecordedCall {
	tool: string;
	args: Record<string, unknown>;
}
interface RecordedAdoption {
	need: string;
	calls: RecordedCall[];
}
interface Library {
	answer: (call: RecordedCall) => string;
	guide: string;
}

const ROOT = resolve(import.meta.dir, '../..');

/** The stdio tool handlers of a checkout, so two revisions answer the same calls in one process. */
async function openLibrary(root: string): Promise<Library> {
	const { handleToolCall, TOOLS } = await import(resolve(root, 'mcp/tools.ts'));
	const { loadRegistry } = await import(resolve(root, 'pattern-library/load.ts'));
	const { QUERY_WORKFLOW } = await import(resolve(root, 'pattern-library/query.ts'));
	const loaded = loadRegistry(resolve(root, 'pattern-library'));
	if (!loaded.registry) throw new Error(`${root}: ${loaded.error}`);
	const context = { registry: loaded.registry, loadError: null, root };
	return {
		answer: ({ tool, args }) => handleToolCall(tool, args, context).content[0].text,
		guide: `${QUERY_WORKFLOW}${JSON.stringify({ tools: TOOLS })}`,
	};
}

const bytes = (text: string) => Buffer.byteLength(text);
const change = (before: number, after: number) => `${(((after - before) / before) * 100).toFixed(1)} %`;

const baseAt = process.argv.indexOf('--base');
if (baseAt === -1) throw new Error('usage: bun run mcp:payload --base <checkout of the revision to compare with>');
const base = await openLibrary(resolve(process.argv[baseAt + 1]));
const current = await openLibrary(ROOT);
const { adoptions } = JSON.parse(
	readFileSync(resolve(ROOT, 'pattern-library/bench/mcp-payload-calls.json'), 'utf8'),
) as { adoptions: RecordedAdoption[] };
if (adoptions.length === 0) throw new Error('no recorded adoption to replay');

const perTool = new Map<string, { calls: number; before: number; after: number }>();
const count = (tool: string, before: number, after: number) => {
	const row = perTool.get(tool) ?? { calls: 0, before: 0, after: 0 };
	perTool.set(tool, { calls: row.calls + 1, before: row.before + before, after: row.after + after });
};

console.log('| Need | Calls | Bytes before | Bytes after | Change |\n|---|---|---|---|---|');
for (const { need, calls } of adoptions) {
	let before = bytes(base.guide);
	let after = bytes(current.guide);
	count('guide and tool list', before, after);
	for (const call of calls) {
		const sizes = [bytes(base.answer(call)), bytes(current.answer(call))] as const;
		count(call.tool, ...sizes);
		before += sizes[0];
		after += sizes[1];
	}
	console.log(`| ${need} | ${calls.length} | ${before} | ${after} | ${change(before, after)} |`);
}
console.log('\n| Tool | Calls | Bytes before | Bytes after | Change |\n|---|---|---|---|---|');
for (const [tool, { calls, before, after }] of perTool)
	console.log(`| ${tool} | ${calls} | ${before} | ${after} | ${change(before, after)} |`);
