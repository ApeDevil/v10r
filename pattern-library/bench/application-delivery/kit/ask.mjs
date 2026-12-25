import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const [tool, input = '{}'] = process.argv.slice(2);
const packaged = fileURLToPath(new URL('../library/server.mjs', import.meta.url));
const server = spawn('node', [packaged], { stdio: ['pipe', 'pipe', 'ignore'] });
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
	clientInfo: { name: 'application-trial', version: '1' },
});
send({ method: 'notifications/initialized' });
if (tool) {
	const result = await ask('tools/call', { name: tool, arguments: JSON.parse(input) });
	console.log(result.content?.map((part) => part.text ?? '').join('\n') ?? JSON.stringify(result));
} else {
	const { tools } = await ask('tools/list', {});
	const described = tools.map(
		(entry) => `${entry.name}: ${entry.description}\n${JSON.stringify(entry.inputSchema)}`,
	);
	console.log([hello.instructions, ...described].join('\n\n'));
}
server.kill();
