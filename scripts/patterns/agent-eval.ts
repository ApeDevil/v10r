/**
 * Agent-assisted evaluation (Slice 4.1): the same blind scenarios as the composition bench, but
 * solved the way a real client works — an agent decomposes the request, discovers candidates,
 * reads their fitness, resolves ambiguity and plans by canonical ids — against the real stdio
 * MCP server. Reported APART from the deterministic single-call score, never combined with it.
 *
 *   bun run scripts/patterns/agent-eval.ts --scenarios pattern-library/bench/composition-fresh-2.json \
 *     --write pattern-library/bench/composition-fresh-2-agent.json [--only G1,G2] [--parallel 4]
 *   bun run scripts/patterns/agent-eval.ts --scenarios <same> --from <written file> --write <file>
 *     # re-score recorded outcomes against the scenarios without running any agent
 *   bun run patterns:bench --scenarios <same> --rescore <the written file> --partial   # score its plans
 *
 * Needs Claude Code (`claude`) signed in, and bun. Each scenario is ONE headless turn in a
 * throwaway directory: --strict-mcp-config (only the v10r server), only the v10r tools allowed,
 * no project CLAUDE.md. The prompt states the request and the target facts the scenario gives,
 * never the expected ids. Exact-id scenarios are skipped (they need no agent).
 *
 * What it records per scenario: model, tool calls by name, turns, input/output/cache tokens and
 * cost as Claude Code reports them, the final ids the agent states, the plan text of its last
 * recommend_emulation_plan call, and the outcome against the scenario's roots.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { loadRegistry } from '../../pattern-library/load.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dir, '../..');
const args = process.argv.slice(2);
const arg = (name: string) => {
	const at = args.indexOf(name);
	return at >= 0 ? args[at + 1] : undefined;
};

interface Scenario {
	id: string;
	category?: string;
	capabilities: string[];
	ids?: string[];
	roots?: string[][];
	required: string[];
	optional: string[];
	acceptable: string[];
	candidates?: string[];
	unsupported?: boolean;
	expectAmbiguous?: boolean;
	target?: { infra?: string[]; lacks?: string[]; has?: string[] };
}

const scenarioFile = arg('--scenarios') ?? 'pattern-library/bench/composition-fresh-2.json';
const only = arg('--only')?.split(',');
const parallel = Number(arg('--parallel') ?? 4);
const scenarios = (JSON.parse(readFileSync(resolve(ROOT, scenarioFile), 'utf8')).scenarios as Scenario[]).filter(
	(scenario) => scenario.capabilities.length > 0 && (!only || only.includes(scenario.id)),
);

function promptOf(scenario: Scenario): string {
	const parts =
		scenario.capabilities.length === 1
			? `The request: "${scenario.capabilities[0]}".`
			: `The request has ${scenario.capabilities.length} parts:\n${scenario.capabilities.map((part, i) => `${i + 1}. "${part}"`).join('\n')}`;
	const target = [
		scenario.target?.infra ? `The target project has this infrastructure: ${scenario.target.infra.join(', ')}.` : '',
		scenario.target?.lacks ? `It does not have: ${scenario.target.lacks.join(', ')}.` : '',
		scenario.target?.has ? `It already implements these library records: ${scenario.target.has.join(', ')}.` : '',
	]
		.filter(Boolean)
		.join(' ');
	return [
		'You are a coding agent planning a feature for a target project by emulating patterns from the v10r pattern library, which you can reach only through the v10r MCP tools.',
		parts,
		target,
		'Find the library records that answer the request and produce an emulation plan by calling recommend_emulation_plan with the canonical ids you chose (add conditions or target arguments when the request or target settles them).',
		'Adopt a record only when its card shows it provides what is asked. If a part is ambiguous (it could mean several different records) or the library does not cover it, adopt nothing for that part and say so.',
		'End your reply with exactly one line: RESULT {"ids":[...],"ambiguous":[...parts...],"unsupported":[...parts...]}',
	]
		.filter(Boolean)
		.join('\n\n');
}

interface Outcome {
	id: string;
	category?: string;
	model: string | null;
	ok: boolean;
	error?: string;
	turns: number | null;
	toolCalls: Record<string, number>;
	usage: { input: number; output: number; cacheCreation: number; cacheRead: number } | null;
	costUsd: number | null;
	durationMs: number | null;
	finalIds: string[];
	ambiguous: string[];
	unsupported: string[];
	planText: string;
	planArgs: unknown;
	/** Per request with roots: did the final ids include one of them. */
	rootsHit: boolean[];
	/** Final ids the scenario neither requires, lists as optional, nor accepts. */
	wrongIds: string[];
	/** For an expected ambiguity or unsupported request: nothing adopted for it. */
	handled: boolean | null;
}

async function solve(scenario: Scenario): Promise<Outcome> {
	const work = mkdtempSync(join(tmpdir(), 'v10r-agent-eval-'));
	const config = join(work, 'mcp.json');
	writeFileSync(
		config,
		JSON.stringify({ mcpServers: { v10r: { command: 'bun', args: [join(ROOT, 'mcp/server.ts')] } } }),
	);
	const base: Outcome = {
		id: scenario.id,
		category: scenario.category,
		model: null,
		ok: false,
		turns: null,
		toolCalls: {},
		usage: null,
		costUsd: null,
		durationMs: null,
		finalIds: [],
		ambiguous: [],
		unsupported: [],
		planText: '',
		planArgs: null,
		rootsHit: [],
		wrongIds: [],
		handled: null,
	};
	let stdout = '';
	try {
		({ stdout } = await run(
			'claude',
			[
				'-p',
				promptOf(scenario),
				'--output-format',
				'stream-json',
				'--verbose',
				'--strict-mcp-config',
				'--mcp-config',
				config,
				'--allowedTools',
				'mcp__v10r__*',
				'--max-turns',
				'20',
				...(process.env.V10R_AGENT_MODEL ? ['--model', process.env.V10R_AGENT_MODEL] : []),
			],
			{ cwd: work, maxBuffer: 64 * 1024 * 1024, timeout: 600_000 },
		));
	} catch (error) {
		stdout = (error as { stdout?: string }).stdout ?? '';
		base.error = String((error as Error).message).slice(0, 300);
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
	const events = stdout
		.split('\n')
		.filter((line) => line.trim().startsWith('{'))
		.map((line) => JSON.parse(line) as Record<string, unknown>);
	const pending = new Map<string, unknown>();
	for (const event of events) {
		if (event.type === 'system' && event.subtype === 'init') base.model = (event.model as string) ?? null;
		const content = ((event.message as { content?: unknown[] } | undefined)?.content ?? []) as Record<
			string,
			unknown
		>[];
		for (const block of content) {
			if (block.type === 'tool_use') {
				const name = String(block.name).replace(/^mcp__v10r__/, '');
				base.toolCalls[name] = (base.toolCalls[name] ?? 0) + 1;
				if (name === 'recommend_emulation_plan') pending.set(String(block.id), block.input);
			}
			if (block.type === 'tool_result' && pending.has(String(block.tool_use_id))) {
				const body = block.content;
				const text = Array.isArray(body)
					? body.map((part) => (part as { text?: string }).text ?? '').join('\n')
					: String(body ?? '');
				base.planText = text;
				base.planArgs = pending.get(String(block.tool_use_id));
			}
		}
		if (event.type === 'result') {
			base.ok = event.subtype === 'success';
			base.turns = (event.num_turns as number) ?? null;
			base.costUsd = (event.total_cost_usd as number) ?? null;
			base.durationMs = (event.duration_ms as number) ?? null;
			const usage = event.usage as Record<string, number> | undefined;
			if (usage) {
				base.usage = {
					input: usage.input_tokens ?? 0,
					output: usage.output_tokens ?? 0,
					cacheCreation: usage.cache_creation_input_tokens ?? 0,
					cacheRead: usage.cache_read_input_tokens ?? 0,
				};
			}
			const final = String(event.result ?? '').match(/RESULT\s*(\{.*\})/);
			if (final) {
				try {
					const parsed = JSON.parse(final[1]) as { ids?: string[]; ambiguous?: string[]; unsupported?: string[] };
					base.finalIds = parsed.ids ?? [];
					base.ambiguous = parsed.ambiguous ?? [];
					base.unsupported = parsed.unsupported ?? [];
				} catch {
					base.error = `unparsable RESULT line: ${final[1].slice(0, 200)}`;
				}
			} else if (base.planArgs) {
				base.finalIds = ((base.planArgs as { ids?: string[] }).ids ?? []) as string[];
			}
		}
	}
	return judge(scenario, base);
}

/** Score one recorded outcome against its scenario (also used by `--from`). */
function judge(scenario: Scenario, outcome: Outcome): Outcome {
	// A root may be a principle (applied, never a step), so the roots count as known too.
	const known = new Set([
		...scenario.required,
		...scenario.optional,
		...scenario.acceptable,
		...(scenario.roots ?? []).flat(),
	]);
	outcome.rootsHit = (scenario.roots ?? [])
		.filter((roots) => roots.length > 0)
		.map((roots) => roots.some((id) => outcome.finalIds.includes(id)));
	outcome.wrongIds = outcome.finalIds.filter((id) => !known.has(id));
	outcome.handled =
		scenario.expectAmbiguous || scenario.unsupported
			? scenario.unsupported
				? outcome.finalIds.length === 0
				: !(scenario.candidates ?? []).some((id) => outcome.finalIds.includes(id))
			: null;
	return outcome;
}

const from = arg('--from');
const recorded = from
	? (JSON.parse(readFileSync(resolve(ROOT, from), 'utf8')) as {
			scenarios: Outcome[];
			measuredAt: string;
			commit: string;
		})
	: undefined;
const outcomes: Outcome[] = recorded
	? recorded.scenarios.flatMap((outcome) => {
			const scenario = scenarios.find((entry) => entry.id === outcome.id);
			return scenario ? [judge(scenario, outcome)] : [];
		})
	: [];
const queue = recorded ? [] : [...scenarios];
await Promise.all(
	Array.from({ length: Math.min(parallel, queue.length) }, async () => {
		while (queue.length > 0) {
			const scenario = queue.shift() as Scenario;
			const outcome = await solve(scenario);
			outcomes.push(outcome);
			console.log(
				`${outcome.id.padEnd(4)} ${outcome.ok ? 'ok ' : 'ERR'} ids=${JSON.stringify(outcome.finalIds)} roots=${JSON.stringify(outcome.rootsHit)} wrong=${JSON.stringify(outcome.wrongIds)} handled=${outcome.handled} calls=${Object.values(outcome.toolCalls).reduce((a, b) => a + b, 0)} $${outcome.costUsd?.toFixed(2)}`,
			);
		}
	}),
);
outcomes.sort((a, b) => scenarios.findIndex((s) => s.id === a.id) - scenarios.findIndex((s) => s.id === b.id));

const sum = (pick: (o: Outcome) => number) => outcomes.reduce((total, o) => total + pick(o), 0);
const hits = outcomes.flatMap((o) => o.rootsHit);
const correct = hits.filter(Boolean).length;
const wrong = sum((o) => o.wrongIds.length);
const resolvable = outcomes.filter((o) => o.handled !== null);
const pct = (part: number, whole: number) => (whole === 0 ? 'n/a' : Math.round((part / whole) * 1000) / 10);
const calls = outcomes.map((o) => Object.values(o.toolCalls).reduce((a, b) => a + b, 0)).sort((a, b) => a - b);
const { registry } = loadRegistry(join(ROOT, 'pattern-library'));
const report = {
	scenarioFile,
	measuredAt: recorded?.measuredAt ?? new Date().toISOString(),
	commit: recorded?.commit ?? (await run('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT })).stdout.trim(),
	rescoredAt: recorded ? new Date().toISOString() : undefined,
	registryDigest: registry ? registryDigest(registry) : null,
	models: [...new Set(outcomes.map((o) => o.model))],
	totals: {
		scenarios: outcomes.length,
		completed: outcomes.filter((o) => o.ok).length,
		requestsWithRoots: hits.length,
		rootRecall: pct(correct, hits.length),
		selectionPrecision: pct(correct, correct + wrong),
		wrongIds: wrong,
		unresolvableHandled: `${resolvable.filter((o) => o.handled).length}/${resolvable.length}`,
		toolCallsMedian: calls[calls.length >> 1] ?? null,
		toolCallsMax: calls.at(-1) ?? null,
		inputTokens: sum((o) => o.usage?.input ?? 0),
		cacheCreationTokens: sum((o) => o.usage?.cacheCreation ?? 0),
		cacheReadTokens: sum((o) => o.usage?.cacheRead ?? 0),
		outputTokens: sum((o) => o.usage?.output ?? 0),
		costUsd: Math.round(sum((o) => o.costUsd ?? 0) * 100) / 100,
	},
	scenarios: outcomes,
	/** In the composition bench's stored-run shape, so `--rescore` scores the agents' plans. */
	commitOfPlans: undefined as string | undefined,
	plans: Object.fromEntries(outcomes.map((o) => [o.id, { text: o.planText, format: 'planner' as const }])),
};
report.commitOfPlans = report.commit;
const writeTo = arg('--write');
if (writeTo) writeFileSync(resolve(ROOT, writeTo), `${JSON.stringify(report, null, '\t')}\n`);
console.log(JSON.stringify(report.totals, null, 2));
