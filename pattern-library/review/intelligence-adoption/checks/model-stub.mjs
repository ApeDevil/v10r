import { once } from 'node:events';
import { createServer } from 'node:http';

const usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
const frame = (data) => `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;

function toolCalls(calls, turn) {
	return calls.map(({ name, args }, index) => ({
		index,
		id: `call_${turn}_${index}`,
		type: 'function',
		function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
	}));
}

async function answerStream(res, reply, base, turn) {
	const chunk = (delta, finish_reason = null) =>
		frame({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] });
	res.writeHead(200, { 'content-type': 'text/event-stream' });
	res.write(chunk({ role: 'assistant', content: '' }));
	if (reply.silent) return;
	for (const piece of reply.pieces ?? (reply.text ? [reply.text] : [])) {
		if (typeof piece === 'number') await new Promise((done) => setTimeout(done, piece));
		else res.write(chunk({ content: piece }));
	}
	if (reply.breaks) {
		await new Promise((done) => setTimeout(done, 30));
		return res.destroy();
	}
	if (reply.errorFrame) return res.end(frame({ error: { message: reply.errorFrame, type: 'server_error' } }));
	if (reply.calls) res.write(chunk({ tool_calls: toolCalls(reply.calls, turn) }));
	res.write(chunk({}, reply.calls ? 'tool_calls' : 'stop'));
	res.write(frame({ ...base, object: 'chat.completion.chunk', choices: [], usage }));
	res.end(frame('[DONE]'));
}

export async function modelStub(play) {
	const requests = [];
	const server = createServer(async (req, res) => {
		let raw = '';
		for await (const part of req) raw += part;
		const entry = { url: req.url, body: raw ? JSON.parse(raw) : null, closed: false };
		res.on('close', () => {
			entry.closed = !res.writableFinished;
		});
		requests.push(entry);
		const turn = requests.length;
		const reply = await play(entry.body, turn);
		if (reply.hang) return;
		if (reply.status) {
			res.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
			return res.end(JSON.stringify({ error: { message: reply.message ?? 'refused', type: 'error', code: null } }));
		}
		const base = { id: `chatcmpl-${turn}`, created: 1_790_000_000, model: entry.body.model ?? 'stub' };
		if (entry.body.stream) return answerStream(res, reply, base, turn);
		const text = (reply.pieces ?? [reply.text ?? '']).filter((piece) => typeof piece === 'string').join('');
		const message = { role: 'assistant', content: reply.calls ? reply.text || null : text, refusal: null };
		if (reply.calls) message.tool_calls = toolCalls(reply.calls, turn);
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(
			JSON.stringify({
				...base,
				object: 'chat.completion',
				choices: [{ index: 0, message, finish_reason: reply.calls ? 'tool_calls' : 'stop', logprobs: null }],
				usage,
			}),
		);
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	return {
		baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
		requests,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

export const textOf = (message) =>
	typeof message.content === 'string'
		? message.content
		: (message.content ?? []).map((part) => part.text ?? '').join('');

export const toolResults = (body) => body.messages.filter(({ role }) => role === 'tool').map(textOf);

export const offeredTools = (body) => (body.tools ?? []).map((tool) => tool.function.name).sort();

export const mayCallTools = (body) => offeredTools(body).length > 0 && body.tool_choice !== 'none';
