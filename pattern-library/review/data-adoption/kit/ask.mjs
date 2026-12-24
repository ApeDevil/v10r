import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const { LIBRARY_SERVER, CONSULT_LOG } = process.env;
const [tool, input = '{}'] = process.argv.slice(2);
const server = spawn('node', [LIBRARY_SERVER], { stdio: ['pipe', 'pipe', 'ignore'] });
const answers = new Map();
createInterface({ input: server.stdout }).on('line', (line) => {
	const message = JSON.parse(line);
	answers.get(message.id)?.(message);
});
const send = (message) => server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
let id = 0;
const ask = (method, params) =>
	new Promise((done) => {
		answers.set(++id, ({ result, error }) => done(error ?? result));
		send({ id, method, params });
	});

const hello = await ask('initialize', {
	protocolVersion: '2025-11-25',
	capabilities: {},
	clientInfo: { name: 'adoption-trial', version: '1' },
});
send({ method: 'notifications/initialized' });
let text;
if (tool) {
	const result = await ask('tools/call', { name: tool, arguments: JSON.parse(input) });
	text = result.content?.map((part) => part.text ?? '').join('\n') ?? JSON.stringify(result);
} else {
	const { tools } = await ask('tools/list', {});
	text = [
		hello.instructions,
		...tools.map((entry) => `${entry.name}: ${entry.description}\n${JSON.stringify(entry.inputSchema)}`),
	].join('\n\n');
}
appendFileSync(CONSULT_LOG, `${JSON.stringify({ by: 'ask', tool: tool ?? 'guide', input, bytes: text.length })}\n`);
console.log(text);
server.kill();
