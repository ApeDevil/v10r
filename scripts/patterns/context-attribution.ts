import type { TranscriptBlock, TranscriptLine } from './agent-context-bench.ts';

export const START_SOURCES = {
	cowork_memory_context: 'memoryListing',
	deferred_tools_delta: 'toolNames',
	mcp_instructions_delta: 'connectorGuides',
	skill_listing: 'skillListing',
	agent_listing_delta: 'agentListing',
} as const;

export type AddedSource = 'brief' | 'memoryPage' | 'connectorGuides' | 'repository' | 'otherTools' | 'notices';

interface Attachment {
	type: string;
	files?: { path: string; type: string; content: string }[];
}

export interface AttributedLine extends TranscriptLine {
	attachment?: Attachment;
	rendered?: { content?: string | { text?: string }[] }[];
}

export interface Step {
	contextTokens: number;
	outputTokens: number;
	addedBytes: Partial<Record<AddedSource, number>>;
}

export interface Attribution {
	model: string;
	startTokens: number;
	startBytes: Record<string, number>;
	steps: Step[];
	copyBytes: number;
	readsCopies: boolean;
}

const EDITING_TOOLS = new Set(['Edit', 'Write', 'SubagentHandback']);
const REPOSITORY_TOOLS = new Set(['Bash', 'Read', 'Grep', 'Glob']);

function textOf(content: string | { text?: string }[] | undefined): string {
	if (typeof content === 'string') return content;
	return (content ?? []).map((part) => part.text ?? '').join('');
}

const bytesOf = (text: string) => Buffer.byteLength(text);

export function copyBytesIn(output: string, copies: string[], tree = ''): number {
	return output
		.split('\n')
		.map((line) => line.replace(tree ? `${tree}/` : './', '').replace(/^\.\//, ''))
		.filter((line) => copies.some((copy) => line.startsWith(copy)))
		.reduce((sum, line) => sum + bytesOf(line) + 1, 0);
}

function sourceOf(tool: string, input: string, brief: string): AddedSource {
	if (tool.startsWith('mcp__memory')) return 'memoryPage';
	if (input.includes(brief)) return 'brief';
	return REPOSITORY_TOOLS.has(tool) ? 'repository' : 'otherTools';
}

export function attributeContext(lines: AttributedLine[], brief: string, copies: string[]): Attribution {
	const calls = new Map<string, Step>();
	const tools = new Map<string, { name: string; input: string }>();
	const startBytes: Record<string, number> = {};
	const tree = brief.replace(/\.md$/, '');
	let pending: Step['addedBytes'] = {};
	let model = '';
	let copyBytes = 0;
	let readsCopies = false;
	const add = (source: AddedSource, bytes: number) => {
		pending[source] = (pending[source] ?? 0) + bytes;
	};
	const start = (source: string, bytes: number) => {
		startBytes[source] = (startBytes[source] ?? 0) + bytes;
	};
	const readBlock = (block: TranscriptBlock) => {
		if (block.type === 'tool_use' && block.id && block.name) {
			const input = JSON.stringify(block.input);
			tools.set(block.id, { name: block.name, input });
			if (copies.some((copy) => input.includes(copy))) readsCopies = true;
		}
		if (block.type !== 'tool_result') return;
		const tool = tools.get(block.tool_use_id ?? '');
		if (!tool || EDITING_TOOLS.has(tool.name)) return;
		const text = textOf(block.content);
		const source = sourceOf(tool.name, tool.input, brief);
		add(source, bytesOf(text));
		if (source === 'repository') copyBytes += copyBytesIn(text, copies, tree);
	};

	for (const { type, message, attachment, rendered } of lines) {
		if (attachment) {
			const text = (rendered ?? []).map((part) => textOf(part.content)).join('');
			const known = START_SOURCES[attachment.type as keyof typeof START_SOURCES];
			if (calls.size > 0) add(known === 'connectorGuides' ? known : 'notices', bytesOf(text));
			else if (attachment.files)
				for (const file of attachment.files)
					start(file.type === 'Project' ? 'repositoryInstructions' : 'personalInstructions', bytesOf(file.content));
			else start(known ?? 'sessionFacts', bytesOf(text));
			continue;
		}
		if (!message) continue;
		if (type === 'assistant' && message.id && message.usage) {
			const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens } = message.usage;
			const contextTokens = input_tokens + cache_creation_input_tokens + cache_read_input_tokens;
			const known = calls.get(message.id);
			if (known) known.outputTokens = output_tokens;
			else {
				calls.set(message.id, { contextTokens, outputTokens: output_tokens, addedBytes: pending });
				pending = {};
				model = message.model ?? model;
			}
		}
		if (typeof message.content === 'string') {
			if (calls.size === 0) start('sessionFacts', bytesOf(message.content));
		} else for (const block of message.content ?? []) readBlock(block);
	}
	const steps = [...calls.values()];
	return { model, startTokens: steps[0].contextTokens, startBytes, steps, copyBytes, readsCopies };
}

export interface TokenShares {
	start: number;
	written: number;
	added: Partial<Record<AddedSource, number>>;
}

export function tokenShares(steps: Step[]): { atTheEnd: TokenShares; resent: TokenShares } {
	const empty = (): TokenShares => ({ start: 0, written: 0, added: {} });
	const atTheEnd = empty();
	const resent = empty();
	atTheEnd.start = steps[0].contextTokens;
	resent.start = steps[0].contextTokens * steps.length;
	for (let index = 1; index < steps.length; index++) {
		const callsCarryingIt = steps.length - index;
		const grown = steps[index].contextTokens - steps[index - 1].contextTokens;
		const sources = Object.entries(steps[index].addedBytes) as [AddedSource, number][];
		const bytes = sources.reduce((sum, [, size]) => sum + size, 0);
		const written = bytes === 0 ? grown : Math.min(grown, steps[index - 1].outputTokens);
		atTheEnd.written += written;
		resent.written += written * callsCarryingIt;
		for (const [source, size] of sources) {
			const tokens = ((grown - written) * size) / bytes;
			atTheEnd.added[source] = (atTheEnd.added[source] ?? 0) + tokens;
			resent.added[source] = (resent.added[source] ?? 0) + tokens * callsCarryingIt;
		}
	}
	return { atTheEnd, resent };
}
