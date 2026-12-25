import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { handleToolCall, TOOLS } from '../../../mcp/tools.ts';
import { loadRegistry } from '../../../pattern-library/load.ts';
import { QUERY_WORKFLOW } from '../../../pattern-library/query.ts';
import { answerIntent, INTENT_SETS } from '../../patterns/intent-answers.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
const { registry, error } = loadRegistry(resolve(ROOT, 'pattern-library'));
if (!registry) throw new Error(error ?? 'registry did not load');
const library = registry;

interface RecordedAdoption {
	calls: { tool: string; args: Record<string, unknown> }[];
}

export function mcpAnswerBytes(): number {
	const { adoptions } = JSON.parse(
		readFileSync(resolve(ROOT, 'pattern-library/bench/mcp-payload-calls.json'), 'utf8'),
	) as { adoptions: RecordedAdoption[] };
	const context = { registry: library, loadError: null, root: ROOT };
	const guide = `${QUERY_WORKFLOW}${JSON.stringify({ tools: TOOLS })}`;
	return adoptions
		.flatMap(({ calls }) => [
			guide,
			...calls
				// `validate_snippet` needs Bun's transpiler; its one answer is 200 bytes.
				.filter(({ tool }) => tool !== 'validate_snippet')
				.map(({ tool, args }) => {
					const answer = handleToolCall(tool, args, context);
					if (answer.isError) throw new Error(`${tool} refused a recorded call: ${answer.content[0].text}`);
					return answer.content[0].text;
				}),
		])
		.reduce((sum, text) => sum + Buffer.byteLength(text), 0);
}

export function discoveryCounts() {
	const rows = INTENT_SETS.intent2().map((entry) => answerIntent(library, entry));
	return {
		rightRecordFirst: rows.filter((row) => row.outcome === 'resolved' && row.rank === 1).length,
		ambiguousAdopted: rows.filter((row) => row.outcome === 'ambiguous' && row.chosen !== null).length,
	};
}
