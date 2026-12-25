import http from 'node:http';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const INPUTS = {
	type: 'object',
	properties: { city: { type: 'string' }, note: { type: 'string' } },
	required: ['city'],
	additionalProperties: false,
};

export const tool = (name, more = {}) => ({ name, description: `${name} for a city`, inputSchema: INPUTS, ...more });

export async function startPartner({ tools, answer, host = '127.0.0.1', port = 0, stream = false }) {
	const partner = { tools, answer, calls: [], requests: [], behave: 'well', host };
	const sockets = new Set();
	const server = http.createServer(async (request, response) => {
		const chunks = [];
		for await (const chunk of request) chunks.push(chunk);
		const body = Buffer.concat(chunks).toString();
		partner.requests.push({ method: request.method, url: request.url, headers: request.headers, body });
		if (partner.behave === 'redirect') return response.writeHead(307, { location: partner.elsewhere }).end();
		if (request.method !== 'POST') return response.writeHead(405).end();
		let message;
		try {
			message = JSON.parse(body);
		} catch {
			return response.writeHead(400).end();
		}
		const { id, method, params } = message;
		if (partner.behave === 'silent') return;
		if (id === undefined) return response.writeHead(202).end();
		const reply = (content) => {
			const text = JSON.stringify({ jsonrpc: '2.0', id, ...content });
			if (stream)
				return response
					.writeHead(200, { 'content-type': 'text/event-stream' })
					.end(`event: message\ndata: ${text}\n\n`);
			response.writeHead(200, { 'content-type': 'application/json' }).end(text);
		};
		if (method === 'initialize') {
			const protocolVersion = VERSIONS.find((version) => version === params?.protocolVersion) ?? VERSIONS[0];
			return reply({
				result: { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'partner', version: '1' } },
			});
		}
		if (method === 'ping') return reply({ result: {} });
		if (method === 'tools/list') return reply({ result: { tools: partner.tools } });
		if (method !== 'tools/call') return reply({ error: { code: -32601, message: 'Method not found' } });
		partner.calls.push({ name: params.name, args: params.arguments });
		if (partner.behave === 'silent-on-call') return;
		if (partner.behave === 'reset-on-call') return request.socket.destroy();
		if (partner.behave === 'garbage-on-call')
			return response.writeHead(200, { 'content-type': 'application/json' }).end('{"jsonrpc":');
		const { text = 'fine', isError = false } = (await partner.answer?.(params, request)) ?? {};
		reply({ result: { content: [{ type: 'text', text }], isError } });
	});
	server.on('connection', (socket) => {
		sockets.add(socket);
		socket.on('close', () => sockets.delete(socket));
	});
	await new Promise((ready, failed) => server.on('error', failed).listen(port, host, ready));
	partner.port = server.address().port;
	partner.connections = () => partner.requests.length;
	partner.close = () => {
		for (const socket of sockets) socket.destroy();
		return new Promise((done) => server.close(done));
	};
	return partner;
}
