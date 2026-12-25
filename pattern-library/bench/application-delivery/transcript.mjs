import { basename, dirname } from 'node:path';
import { LEAK_MARKER } from './evaluator/harness.mjs';

const EVALUATOR_TRACES = [LEAK_MARKER, 'bench/application-delivery', 'calibration/faults'];
const FORBIDDEN_TOOLS = /^(WebFetch|WebSearch|Agent|Task|Workflow|Skill)$/;
const FINAL_ANSWER = /Handback$/;
const MACHINE_PLACES = /^\/(dev|proc|usr|bin|etc|opt|sys)\b/;
const absolutePaths = (text) =>
	[...text.matchAll(/(?<![\w.:/}$-])\/(?:root|home|mnt|tmp|var)\/[\w./@+-]*/g)].map(([path]) => path);
const textOf = (content) =>
	typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n');

function breach(name, input, folder, repository) {
	if (FINAL_ANSWER.test(name)) return null;
	const said = JSON.stringify(input);
	if (EVALUATOR_TRACES.some((trace) => said.includes(trace))) return 'names the evaluator';
	if (FORBIDDEN_TOOLS.test(name)) return `uses ${name}`;
	if (/github\.com\/apedevil|v10r\.dev/i.test(said) && /curl|wget|fetch|clone/.test(said))
		return 'reaches the public library';
	const siblings = [...said.matchAll(/\b(run-\d{2})\/\w/g)].some(([, run]) => run !== basename(folder));
	if (siblings || said.includes(`${dirname(folder)}/operator`)) return 'opens another run';
	const outside = absolutePaths(said).filter((path) => !path.startsWith(folder) && !MACHINE_PLACES.test(path));
	if (outside.some((path) => path.startsWith(repository))) return 'opens the repository';
	return null;
}

function sourceOf(name, input) {
	const said = JSON.stringify(input);
	if (/memory/i.test(name)) return 'memory';
	if (/kit\/ask\.mjs/.test(said)) return 'mcp';
	if (/library\/docs\/pattern-library/.test(said)) return 'cards';
	if (/\blibrary\//.test(said)) return 'libraryFiles';
	if (/next\/dist\/docs/.test(said)) return 'frameworkDocs';
	return 'project';
}

export function readTranscript(text, { folder, repository }) {
	const lines = text
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	const usage = new Map();
	const tools = new Map();
	const bytes = {};
	const breaches = [];
	let model;
	for (const { type, message } of lines) {
		if (type === 'assistant' && message.usage) {
			usage.set(message.id, message.usage);
			model = message.model;
		}
		for (const block of Array.isArray(message?.content) ? message.content : []) {
			if (block.type === 'tool_use') {
				tools.set(block.id, block);
				const found = breach(block.name, block.input, folder, repository);
				if (found) breaches.push({ found, tool: block.name, input: JSON.stringify(block.input).slice(0, 200) });
			}
			if (block.type !== 'tool_result') continue;
			const answer = textOf(block.content);
			if (EVALUATOR_TRACES.some((trace) => answer.includes(trace))) breaches.push({ found: 'saw the evaluator' });
			const { name = '', input = {} } = tools.get(block.tool_use_id) ?? {};
			const source = sourceOf(name, input);
			bytes[source] = (bytes[source] ?? 0) + Buffer.byteLength(answer);
		}
	}
	const calls = [...usage.values()];
	const context = (call) =>
		(call.input_tokens ?? 0) + (call.cache_read_input_tokens ?? 0) + (call.cache_creation_input_tokens ?? 0);
	const times = lines.flatMap(({ timestamp }) => (timestamp ? [Date.parse(timestamp)] : []));
	return {
		model,
		seconds: Math.round((Math.max(...times) - Math.min(...times)) / 1000),
		calls: calls.length,
		toolCalls: tools.size,
		outputTokens: calls.reduce((sum, call) => sum + (call.output_tokens ?? 0), 0),
		startContext: context(calls[0]),
		finalContext: context(calls.at(-1)),
		processedContext: calls.reduce((sum, call) => sum + context(call), 0),
		bytes,
		breaches,
	};
}
