export interface ToolCall {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
}
export type Message =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
	| { role: 'tool'; tool_call_id: string; content: string };
export interface ToolSpec {
	name: string;
	description: string;
	parameters: object;
}

export async function askModel(baseUrl: string, messages: Message[], tools: ToolSpec[]) {
	const response = await fetch(`${baseUrl}/chat/completions`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			model: 'default',
			messages,
			...(tools.length > 0 && { tools: tools.map((spec) => ({ type: 'function', function: spec })) }),
		}),
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) throw new Error(`The model answered with status ${response.status}`);
	const { choices } = (await response.json()) as {
		choices: { message: { content: string | null; tool_calls?: ToolCall[] } }[];
	};
	return choices[0].message;
}

export async function runTurn(options: {
	baseUrl: string;
	messages: Message[];
	tools: ToolSpec[];
	maxRequests: number;
	execute: (name: string, input: Record<string, unknown> | null) => Promise<string>;
}): Promise<string> {
	const { baseUrl, messages, tools, maxRequests, execute } = options;
	for (let request = 1; ; request += 1) {
		const last = request >= maxRequests;
		const answer = await askModel(baseUrl, messages, last ? [] : tools);
		if (last || !answer.tool_calls?.length) {
			const text = answer.content ?? '';
			messages.push({ role: 'assistant', content: text });
			return text;
		}
		messages.push({ role: 'assistant', content: answer.content, tool_calls: answer.tool_calls });
		for (const call of answer.tool_calls) {
			const content = await execute(call.function.name, parseInput(call.function.arguments));
			messages.push({ role: 'tool', tool_call_id: call.id, content });
		}
	}
}

function parseInput(text: string): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(text);
		return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

export const object = (properties: Record<string, object>) => ({
	type: 'object',
	properties,
	required: Object.keys(properties),
	additionalProperties: false,
});
