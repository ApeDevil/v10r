export interface TranscriptLine {
	type?: string;
	timestamp: string;
	message?: {
		id?: string;
		model?: string;
		usage?: Record<string, number>;
		content?: string | TranscriptBlock[];
	};
}

export interface TranscriptBlock {
	type: string;
	id?: string;
	name?: string;
	text?: string;
	input?: Record<string, unknown>;
	tool_use_id?: string;
	content?: string | { text?: string }[];
}

export interface TranscriptMeasures {
	model: string;
	turns: number;
	startTokens: number;
	endTokens: number;
	processedTokens: number;
	outputTokens: number;
	repositoryBytes: number;
	memoryBytes: number;
	filesOpened: number;
	seconds: number;
}

const EDITING_TOOLS = new Set(['Edit', 'Write', 'SubagentHandback']);

export function parseTranscript(text: string): TranscriptLine[] {
	return text
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
}

function blocksOf({ message }: TranscriptLine): TranscriptBlock[] {
	return message && Array.isArray(message.content) ? message.content : [];
}

export function toolInputs(lines: TranscriptLine[]): string[] {
	return lines.flatMap((line) =>
		blocksOf(line)
			.filter((block) => block.type === 'tool_use')
			.map((block) => JSON.stringify(block.input)),
	);
}

export function finalText(lines: TranscriptLine[]): string {
	const said = lines
		.filter((line) => line.type === 'assistant')
		.flatMap(blocksOf)
		.map((block) => (block.name === 'SubagentHandback' ? String(block.input?.message) : (block.text ?? '')))
		.filter((text) => text.trim());
	return said.at(-1)?.trim() ?? '';
}

export function measureTranscript(lines: TranscriptLine[], projectPath: RegExp): TranscriptMeasures {
	const usage = new Map<string, Record<string, number>>();
	const toolNames = new Map<string, string>();
	const opened = new Set<string>();
	let model = '';
	let repositoryBytes = 0;
	let memoryBytes = 0;
	for (const line of lines) {
		const { type, message } = line;
		if (!message || typeof message.content === 'string') continue;
		if (type === 'assistant' && message.id && message.usage) {
			usage.set(message.id, message.usage);
			model = message.model ?? model;
		}
		for (const block of blocksOf(line)) {
			if (block.type === 'tool_use' && block.id && block.name) {
				toolNames.set(block.id, block.name);
				for (const path of JSON.stringify(block.input).match(projectPath) ?? []) opened.add(path);
			}
			if (block.type !== 'tool_result') continue;
			const tool = toolNames.get(block.tool_use_id ?? '') ?? '';
			if (EDITING_TOOLS.has(tool)) continue;
			const text =
				typeof block.content === 'string'
					? block.content
					: (block.content ?? []).map((part) => part.text ?? '').join('');
			if (tool.startsWith('mcp__memory')) memoryBytes += Buffer.byteLength(text);
			else repositoryBytes += Buffer.byteLength(text);
		}
	}
	const calls = [...usage.values()];
	const contextOf = (call: Record<string, number>) =>
		call.input_tokens + call.cache_creation_input_tokens + call.cache_read_input_tokens;
	const elapsed = Date.parse(lines[lines.length - 1].timestamp) - Date.parse(lines[0].timestamp);
	return {
		model,
		turns: calls.length,
		startTokens: contextOf(calls[0]),
		endTokens: contextOf(calls[calls.length - 1]),
		processedTokens: calls.reduce((sum, call) => sum + contextOf(call), 0),
		outputTokens: calls.reduce((sum, call) => sum + call.output_tokens, 0),
		repositoryBytes,
		memoryBytes,
		filesOpened: opened.size,
		seconds: Math.round(elapsed / 1000),
	};
}
